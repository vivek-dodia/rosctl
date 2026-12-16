"""Global search for the Cmd+K palette: devices, sites, DHCP leases and prefixes in one call."""
import ipaddress
import re
from datetime import datetime

from fastapi import APIRouter, Query
from pydantic import BaseModel
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.dialects.postgresql import INET

from app.api.deps import DB, CurrentUser
from app.api.kea import _lease_search_conditions
from app.api.units import _contacts_by_unit, unit_search_conditions
from app.core.units import format_phone
from app.core.kea_search import like_pattern, mac_fragment
from app.models import Device
from app.models.kea_lease import KeaLeaseRecord
from app.models.kea_prefix import KeaPrefix
from app.models.site import Site, site_label
from app.models.call import Call
from app.models.ticket import Ticket
from app.models.unit import Unit

router = APIRouter()

MIN_QUERY = 2
DEVICE_LIMIT, SITE_LIMIT, LEASE_LIMIT, PREFIX_LIMIT, UNIT_LIMIT, CALLER_LIMIT, TICKET_LIMIT = 8, 5, 8, 5, 8, 5, 6


class SearchDevice(BaseModel):
    id: int
    name: str
    host: str | None = None
    status: str
    role: str | None = None
    board: str | None = None
    site_name: str | None = None
    matched_mac: str | None = None   # set when the query matched one of the device's MAC addresses


class SearchSite(BaseModel):
    id: int
    name: str
    location: str | None = None
    device_count: int = 0


class SearchLease(BaseModel):
    id: int
    mac: str
    ip_address: str
    hostname: str | None = None
    vendor: str | None = None
    circuit_id: str | None = None
    remote_id: str | None = None
    prefix_id: int | None = None
    prefix: str | None = None
    site_name: str | None = None
    device_id: int | None = None     # the rosctl device holding this lease, if adopted


class SearchPrefix(BaseModel):
    id: int
    prefix: str
    site_name: str | None = None
    vlan: str | None = None
    active_leases: int = 0


class SearchUnit(BaseModel):
    id: int
    name: str
    unit: str
    site_name: str
    contact_name: str | None = None
    contact_phone: str | None = None


class SearchCaller(BaseModel):
    number: str             # digits
    display: str | None = None
    calls: int
    last_call_at: datetime


class SearchTicket(BaseModel):
    id: int
    identifier: str         # "TKT-12"
    title: str
    done: bool
    unit: str | None = None          # "Unit 251 · Liberty Terrace (000017)"
    contact_name: str | None = None


class SearchResponse(BaseModel):
    query: str
    devices: list[SearchDevice] = []
    sites: list[SearchSite] = []
    leases: list[SearchLease] = []
    lease_total: int = 0             # active leases matching, of which `leases` is the first few
    prefixes: list[SearchPrefix] = []
    units: list[SearchUnit] = []
    callers: list[SearchCaller] = []     # phone numbers in the call log, when the query is part of a number
    tickets: list[SearchTicket] = []     # open ones first


def ip_address_of(term: str) -> str | None:
    """The term as an IPv4 address, or None."""
    try:
        return str(ipaddress.IPv4Address(term))
    except ValueError:
        return None


def matching_mac(fragment: str | None, macs: list[str | None]) -> str | None:
    """The first of a device's MACs that contains the fragment ('AA:BB'), upper-cased."""
    if not fragment:
        return None
    for mac in macs:
        if mac and fragment in mac.upper().replace("-", ":"):
            return mac.upper().replace("-", ":")
    return None


@router.get("/search", response_model=SearchResponse)
async def global_search(
    db: DB, current_user: CurrentUser,
    q: str = Query("", max_length=100, description="What to look for; every word has to match"),
):
    """
    One query across the fleet. Devices match on name, identity, address, serial, model, site and
    any of their MAC addresses; sites on name and location; leases the way the Kea lease search
    does (MAC in any notation, IP, hostname, option 82, ``pon 3`` …); prefixes on their text, site
    and VLAN, and on containing the IP address that was typed.
    """
    query = q.strip()
    if len(query) < MIN_QUERY:
        return SearchResponse(query=query)
    words = query.split()

    def all_words(*columns, extra=None):
        """AND over the words of (OR over the columns); `extra(word)` may add alternatives."""
        clauses = []
        for word in words:
            pattern = like_pattern(word)
            alternatives = [column.ilike(pattern, escape="\\") for column in columns]
            if extra:
                alternatives += extra(word)
            clauses.append(or_(*alternatives))
        return clauses

    # Devices
    macs_text = cast(Device.interface_macs, String)

    def device_mac(word):
        fragment = mac_fragment(word)
        if not fragment:
            return []
        pattern = like_pattern(fragment)
        return [Device.mac_address.ilike(pattern, escape="\\"), macs_text.ilike(pattern, escape="\\")]

    device_rows = (await db.execute(
        select(Device, Site.name)
        .outerjoin(Site, Site.id == Device.site_id)
        .where(*all_words(Device.name, Device.identity, Device.host, Device.serial, Device.board, Device.device_role, Site.name, extra=device_mac))
        .order_by(func.coalesce(Device.identity, Device.name, Device.host))
        .limit(DEVICE_LIMIT)
    )).all()
    fragments = [f for f in (mac_fragment(w) for w in words) if f]
    devices = [
        SearchDevice(
            id=d.id, name=d.identity or d.name or d.host or f"device {d.id}", host=d.host, status=d.status, role=d.role,
            board=d.board, site_name=site_name,
            matched_mac=next((m for m in (matching_mac(f, [d.mac_address, *(d.interface_macs or [])]) for f in fragments) if m), None),
        )
        for d, site_name in device_rows
    ]

    # Sites
    counts = select(Device.site_id, func.count(Device.id).label("n")).where(Device.site_id.isnot(None)).group_by(Device.site_id).subquery()
    site_rows = (await db.execute(
        select(Site, func.coalesce(counts.c.n, 0))
        .outerjoin(counts, counts.c.site_id == Site.id)
        .where(*all_words(Site.name, Site.location, Site.description))
        .order_by(Site.name)
        .limit(SITE_LIMIT)
    )).all()
    sites = [SearchSite(id=s.id, name=s.name, location=s.location, device_count=n) for s, n in site_rows]

    # Leases (active only), with the same matching as the Kea DHCP Leases search box
    lease_conditions = [KeaLeaseRecord.active.is_(True), *await _lease_search_conditions(db, query)]
    lease_total = (await db.execute(select(func.count()).select_from(KeaLeaseRecord).where(*lease_conditions))).scalar_one()
    lease_rows = (await db.execute(
        select(KeaLeaseRecord, KeaPrefix.prefix, KeaPrefix.site_name)
        .outerjoin(KeaPrefix, KeaPrefix.id == KeaLeaseRecord.prefix_id)
        .where(*lease_conditions)
        .order_by(KeaLeaseRecord.last_seen.desc(), KeaLeaseRecord.ip_address)
        .limit(LEASE_LIMIT)
    )).all() if lease_total else []
    leases = [
        SearchLease(
            id=l.id, mac=l.mac, ip_address=l.ip_address, hostname=l.hostname, vendor=l.vendor, circuit_id=l.circuit_id,
            remote_id=l.remote_id, prefix_id=l.prefix_id, prefix=prefix, site_name=site_name, device_id=l.device_id,
        )
        for l, prefix, site_name in lease_rows
    ]

    # Prefixes: by text, or the one an IP address falls in
    def prefix_contains(word):
        address = ip_address_of(word)
        return [cast(KeaPrefix.prefix, INET).op(">>=")(cast(address, INET))] if address else []

    prefix_rows = (await db.execute(
        select(KeaPrefix)
        .where(*all_words(KeaPrefix.prefix, KeaPrefix.site_name, KeaPrefix.vlan, KeaPrefix.description, extra=prefix_contains))
        .order_by(KeaPrefix.is_container, KeaPrefix.site_name.nulls_last(), KeaPrefix.prefix)
        .limit(PREFIX_LIMIT)
    )).scalars().all()
    prefixes = [
        SearchPrefix(id=p.id, prefix=p.prefix, site_name=p.site_name, vlan=p.vlan, active_leases=p.active_leases) for p in prefix_rows
    ]

    # Units, by number, name, site, or a contact's name / phone number
    unit_rows = (await db.execute(
        select(Unit, site_label()).join(Site, Site.id == Unit.site_id)
        .where(Unit.removed_at.is_(None), *unit_search_conditions(query))
        .order_by(Site.name, Unit.building_code, func.length(Unit.unit), Unit.unit)
        .limit(UNIT_LIMIT)
    )).all()
    unit_contacts = await _contacts_by_unit(db, [unit.id for unit, _ in unit_rows])
    units = []
    for unit, site_name in unit_rows:
        first = (unit_contacts.get(unit.id) or [None])[0]
        units.append(SearchUnit(
            id=unit.id, name=unit.name, unit=unit.unit, site_name=site_name,
            contact_name=first.name if first else None, contact_phone=format_phone(first.phone) if first else None,
        ))

    # Phone numbers in the call log: only for a query that is digits (with the usual punctuation)
    callers = []
    digits = re.sub(r"\D", "", query)
    if len(digits) >= 4 and re.fullmatch(r"[\d\s()+.\-]+", query):
        caller_rows = (await db.execute(
            select(Call.contact_number, func.count(Call.id), func.max(Call.started_at))
            .where(Call.contact_number.like(f"%{digits}%")).group_by(Call.contact_number)
            .order_by(func.max(Call.started_at).desc()).limit(CALLER_LIMIT)
        )).all()
        callers = [SearchCaller(number=n, display=format_phone(n), calls=c, last_call_at=last) for n, c, last in caller_rows]

    # Tickets, by identifier ("TKT-12", or just "12" after a "#"), title, or the caller's name or number
    def ticket_number(word):
        return [Ticket.identifier.ilike(like_pattern(word.lstrip("#")), escape="\\")] if word.startswith("#") and len(word) > 1 else []

    if len(digits) >= 4 and re.fullmatch(r"[\d\s()+.\-]+", query):
        # Digits only: a phone number however it was spaced, or a number in the identifier or title
        whole = like_pattern(query)
        ticket_conditions = [or_(
            Ticket.contact_number.like(f"%{digits}%"), Ticket.identifier.ilike(whole, escape="\\"), Ticket.title.ilike(whole, escape="\\"),
        )]
    else:
        ticket_conditions = all_words(Ticket.identifier, Ticket.title, Ticket.contact_name, extra=ticket_number)
    ticket_rows = (await db.execute(
        select(Ticket, Unit.unit, site_label())
        .outerjoin(Unit, Unit.id == Ticket.unit_id).outerjoin(Site, Site.id == Unit.site_id)
        .where(*ticket_conditions)
        .order_by(Ticket.done, Ticket.updated_at.desc()).limit(TICKET_LIMIT)
    )).all()
    tickets = [
        SearchTicket(
            id=t.id, identifier=t.identifier, title=t.title, done=t.done, contact_name=t.contact_name,
            unit=f"Unit {unit} · {site_name}" if unit else None,
        )
        for t, unit, site_name in ticket_rows
    ]

    return SearchResponse(
        query=query, devices=devices, sites=sites, leases=leases, lease_total=lease_total, prefixes=prefixes, units=units,
        callers=callers, tickets=tickets,
    )
