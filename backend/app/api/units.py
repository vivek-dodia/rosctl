"""Units (customers): the list across sites, one unit with its contacts, and caller lookup."""
import re
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select, update

from app.api.deps import DB, CurrentAdmin, CurrentUser, require_write_permission
from app.core.kea_search import like_pattern
from app.core.netbox_client import NetBoxClient
from app.core.netbox_scheduler import get_setting_value
from app.core.security import decrypt_credential
from app.core.units import format_phone, normalize_phone, unit_sort_key
from app.core.calls_sync import rematch_calls
from app.core.units_sync import sync_units
from app.models import User
from app.models.site import Site, site_label
from app.models.call import Call
from app.models.unit import Unit, UnitContact

router = APIRouter()

CustomerEditor = Annotated[User | None, Depends(require_write_permission("customers:write"))]
MAX_PAGE = 500


class ContactResponse(BaseModel):
    id: int
    unit_id: int
    name: str | None = None
    phone: str | None = None            # normalised digits
    phone_display: str | None = None    # formatted for reading
    email: str | None = None
    notes: str | None = None
    source: str
    confirmed_at: datetime


class UnitResponse(BaseModel):
    id: int
    name: str                           # 000027.001.Unit101
    unit: str                           # 101
    description: str | None = None
    site_id: int
    site_name: str
    group_name: str
    building_code: str
    building_name: str | None = None
    removed: bool = False               # its tenant is gone from NetBox
    contact_count: int = 0
    contact_name: str | None = None     # the most recently confirmed contact
    contact_phone: str | None = None
    last_call_at: datetime | None = None
    call_count: int = 0


class UnitList(BaseModel):
    units: list[UnitResponse]
    total: int                          # matching the filters
    with_contact: int                   # of those, how many have at least one contact


class UnitDetail(UnitResponse):
    contacts: list[ContactResponse] = []


class UnitBuilding(BaseModel):
    code: str
    name: str | None = None
    units: int


class UnitSiteSummary(BaseModel):
    site_id: int
    site_name: str
    units: int
    with_contact: int
    buildings: list[UnitBuilding] = []


class ContactBody(BaseModel):
    name: str | None = Field(None, max_length=150)
    phone: str | None = Field(None, max_length=40)
    email: str | None = Field(None, max_length=255)
    notes: str | None = Field(None, max_length=2000)
    source: str = Field("manual", pattern="^(manual|call|splynx)$")


class PhoneMatch(BaseModel):
    contact: ContactResponse
    unit: UnitResponse


def _contact(row: UnitContact) -> ContactResponse:
    return ContactResponse(
        id=row.id, unit_id=row.unit_id, name=row.name, phone=row.phone, phone_display=format_phone(row.phone),
        email=row.email, notes=row.notes, source=row.source, confirmed_at=row.confirmed_at,
    )


async def _calls_by_unit(db, unit_ids: list[int]) -> dict[int, tuple[int, datetime]]:
    """Each unit's call count and most recent call."""
    if not unit_ids:
        return {}
    rows = (await db.execute(
        select(Call.unit_id, func.count(Call.id), func.max(Call.started_at)).where(Call.unit_id.in_(unit_ids)).group_by(Call.unit_id)
    )).all()
    return {unit_id: (count, last) for unit_id, count, last in rows}


def _unit(row: Unit, site_name: str, contacts: list[UnitContact] | None = None, calls: tuple[int, datetime] | None = None) -> dict:
    contacts = contacts or []
    first = contacts[0] if contacts else None
    return dict(
        id=row.id, name=row.name, unit=row.unit, description=row.description, site_id=row.site_id, site_name=site_name,
        group_name=row.group_name, building_code=row.building_code, building_name=row.building_name,
        removed=row.removed_at is not None, contact_count=len(contacts),
        contact_name=first.name if first else None, contact_phone=format_phone(first.phone) if first else None,
        call_count=calls[0] if calls else 0, last_call_at=calls[1] if calls else None,
    )


async def _contacts_by_unit(db, unit_ids: list[int]) -> dict[int, list[UnitContact]]:
    """Each unit's contacts, most recently confirmed first."""
    grouped: dict[int, list[UnitContact]] = {}
    if unit_ids:
        rows = (await db.execute(
            select(UnitContact).where(UnitContact.unit_id.in_(unit_ids)).order_by(UnitContact.confirmed_at.desc(), UnitContact.id)
        )).scalars().all()
        for row in rows:
            grouped.setdefault(row.unit_id, []).append(row)
    return grouped


def unit_search_conditions(search: str | None) -> list:
    """Every word has to match the unit (name, number, description, building, site) or one of
    its contacts (name, email, or a phone number containing the word's digits)."""
    conditions = []
    for word in (search or "").split():
        like = like_pattern(word)
        digits = re.sub(r"\D", "", word)
        contact_match = [UnitContact.name.ilike(like, escape="\\"), UnitContact.email.ilike(like, escape="\\")]
        if len(digits) >= 3 and not re.search(r"[A-Za-z]", word):
            contact_match.append(UnitContact.phone.like(f"%{digits}%"))
        conditions.append(or_(
            Unit.name.ilike(like, escape="\\"), Unit.unit.ilike(like, escape="\\"), Unit.description.ilike(like, escape="\\"),
            Unit.building_name.ilike(like, escape="\\"), Site.name.ilike(like, escape="\\"), Site.description.ilike(like, escape="\\"),
            Unit.id.in_(select(UnitContact.unit_id).where(or_(*contact_match))),
        ))
    return conditions


@router.get("/units", response_model=UnitList)
async def list_units(
    db: DB, current_user: CurrentUser,
    search: str | None = Query(None, max_length=100),
    site_id: int | None = Query(None),
    building: str | None = Query(None, max_length=50, description="Building code within the site"),
    contact: str | None = Query(None, pattern="^(with|without)$", description="Only units with, or without, a contact"),
    include_removed: bool = Query(False),
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=MAX_PAGE),
):
    """Units across every site, for the Customers page."""
    has_contact = Unit.id.in_(select(UnitContact.unit_id))
    conditions = unit_search_conditions(search)
    if site_id is not None:
        conditions.append(Unit.site_id == site_id)
    if building is not None:
        conditions.append(Unit.building_code == building)
    if contact:
        conditions.append(has_contact if contact == "with" else ~has_contact)
    if not include_removed:
        conditions.append(Unit.removed_at.is_(None))
    base = select(Unit, site_label()).join(Site, Site.id == Unit.site_id).where(*conditions)
    rows = (await db.execute(base)).all()
    rows.sort(key=lambda row: (row[1].lower(), *unit_sort_key(row[0].building_code, row[0].unit)))
    page = rows[skip:skip + limit]
    contacts = await _contacts_by_unit(db, [unit.id for unit, _ in rows])
    calls = await _calls_by_unit(db, [unit.id for unit, _ in page])
    return UnitList(
        units=[UnitResponse(**_unit(unit, site_name, contacts.get(unit.id), calls.get(unit.id))) for unit, site_name in page],
        total=len(rows),
        with_contact=sum(1 for unit, _ in rows if unit.id in contacts),
    )


@router.get("/units/sites", response_model=list[UnitSiteSummary])
async def list_unit_sites(db: DB, current_user: CurrentUser):
    """Sites that have units, with how many and how many of those have a contact (for the site filter)."""
    has_contact = Unit.id.in_(select(UnitContact.unit_id))
    rows = (await db.execute(
        select(Site.id, site_label(), func.count(Unit.id), func.count(Unit.id).filter(has_contact))
        .join(Unit, Unit.site_id == Site.id).where(Unit.removed_at.is_(None))
        .group_by(Site.id, Site.name, Site.description).order_by(Site.name)
    )).all()
    buildings: dict[int, list[UnitBuilding]] = {}
    for site_id, code, name, count in (await db.execute(
        select(Unit.site_id, Unit.building_code, func.max(Unit.building_name), func.count(Unit.id))
        .where(Unit.removed_at.is_(None)).group_by(Unit.site_id, Unit.building_code).order_by(Unit.site_id, Unit.building_code)
    )).all():
        buildings.setdefault(site_id, []).append(UnitBuilding(code=code, name=name, units=count))
    return [UnitSiteSummary(site_id=i, site_name=n, units=u, with_contact=w, buildings=buildings.get(i, [])) for i, n, u, w in rows]


@router.get("/units/lookup", response_model=list[PhoneMatch])
async def lookup_phone(db: DB, current_user: CurrentUser, phone: str = Query(..., min_length=3, max_length=40)):
    """Who a phone number belongs to: every unit it is recorded at, most recently confirmed first."""
    number = normalize_phone(phone)
    if number is None:
        return []
    rows = (await db.execute(
        select(UnitContact, Unit, site_label())
        .join(Unit, Unit.id == UnitContact.unit_id).join(Site, Site.id == Unit.site_id)
        .where(UnitContact.phone == number)
        .order_by(UnitContact.confirmed_at.desc(), UnitContact.id)
    )).all()
    contacts = await _contacts_by_unit(db, [unit.id for _, unit, _ in rows])
    return [
        PhoneMatch(contact=_contact(contact), unit=UnitResponse(**_unit(unit, site_name, contacts.get(unit.id))))
        for contact, unit, site_name in rows
    ]


@router.post("/units/sync")
async def sync_units_now(db: DB, current_user: CurrentAdmin):
    """Copy the units from NetBox now instead of waiting for the next NetBox sync."""
    if await get_setting_value(db, "netbox_enabled", "false") != "true":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The NetBox integration is not enabled")
    url, encrypted = await get_setting_value(db, "netbox_url", ""), await get_setting_value(db, "netbox_token", "")
    if not url or not encrypted:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="NetBox URL or token not configured")
    try:
        token = decrypt_credential(encrypted)
    except Exception:  # noqa: BLE001
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="The stored NetBox token cannot be read; save it again in Settings")
    result = await sync_units(db, NetBoxClient(url, token))
    if result is None:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="NetBox could not be read; nothing was changed")
    await db.commit()
    return result


async def _get_unit(db, unit_id: int) -> tuple[Unit, str]:
    row = (await db.execute(select(Unit, site_label()).join(Site, Site.id == Unit.site_id).where(Unit.id == unit_id))).first()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unit not found")
    return row[0], row[1]


@router.get("/units/{unit_id}", response_model=UnitDetail)
async def get_unit(unit_id: int, db: DB, current_user: CurrentUser):
    unit, site_name = await _get_unit(db, unit_id)
    contacts = (await _contacts_by_unit(db, [unit.id])).get(unit.id, [])
    calls = (await _calls_by_unit(db, [unit.id])).get(unit.id)
    return UnitDetail(**_unit(unit, site_name, contacts, calls), contacts=[_contact(c) for c in contacts])


def _clean(body: ContactBody) -> tuple[str | None, str | None, str | None, str | None]:
    name, email = (body.name or "").strip() or None, (body.email or "").strip().lower() or None
    notes = (body.notes or "").strip() or None
    phone = normalize_phone(body.phone)
    if body.phone and body.phone.strip() and phone is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That does not look like a phone number")
    if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="That does not look like an email address")
    if not (name or phone or email):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="A contact needs a name, a phone number or an email")
    return name, phone, email, notes


@router.post("/units/{unit_id}/contacts", response_model=ContactResponse)
async def add_contact(unit_id: int, body: ContactBody, db: DB, current_user: CustomerEditor):
    """
    Record a person at a unit. Adding a phone number the unit already has confirms that contact
    again (and fills in what it lacked) instead of making a second one.
    """
    await _get_unit(db, unit_id)
    name, phone, email, notes = _clean(body)
    row = None
    if phone:
        row = (await db.execute(select(UnitContact).where(UnitContact.unit_id == unit_id, UnitContact.phone == phone))).scalars().first()
    if row is None:
        row = UnitContact(unit_id=unit_id, name=name, phone=phone, email=email, notes=notes, source=body.source)
        db.add(row)
    else:
        row.name, row.email, row.notes = name or row.name, email or row.email, notes or row.notes
        row.confirmed_at = datetime.now(timezone.utc)
    await db.flush()
    await rematch_calls(db, {phone} if phone else set())
    await db.commit()
    await db.refresh(row)
    return _contact(row)


async def _get_contact(db, contact_id: int) -> UnitContact:
    row = (await db.execute(select(UnitContact).where(UnitContact.id == contact_id))).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found")
    return row


async def _unmatch_number(db, unit_id: int, phone: str) -> None:
    """
    A number no longer recorded at a unit: the calls that were matched to the unit through it
    on their own go back to waiting (or to the number's other unit, on the rematch that follows).
    Calls a person assigned stay.
    """
    still_there = (await db.execute(
        select(func.count(UnitContact.id)).where(UnitContact.unit_id == unit_id, UnitContact.phone == phone)
    )).scalar_one()
    if not still_there:
        await db.execute(
            update(Call).where(Call.contact_number == phone, Call.unit_id == unit_id, Call.match_source == "auto")
            .values(unit_id=None, match_source=None)
        )


@router.put("/unit-contacts/{contact_id}", response_model=ContactResponse)
async def update_contact(contact_id: int, body: ContactBody, db: DB, current_user: CustomerEditor):
    row = await _get_contact(db, contact_id)
    old_phone = row.phone
    row.name, row.phone, row.email, row.notes = _clean(body)
    row.confirmed_at = datetime.now(timezone.utc)
    await db.flush()
    if old_phone and old_phone != row.phone:
        await _unmatch_number(db, row.unit_id, old_phone)
    await rematch_calls(db, {p for p in (row.phone, old_phone) if p})
    await db.commit()
    await db.refresh(row)
    return _contact(row)


@router.delete("/unit-contacts/{contact_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_contact(contact_id: int, db: DB, current_user: CustomerEditor):
    row = await _get_contact(db, contact_id)
    unit_id, phone = row.unit_id, row.phone
    await db.delete(row)
    await db.flush()
    if phone:
        await _unmatch_number(db, unit_id, phone)
        await rematch_calls(db, {phone})
    await db.commit()
