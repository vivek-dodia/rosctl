"""Calls: the phone system's call log, and which unit each call was with."""
import re
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select, update

from app.api.deps import DB, CurrentAdmin, CurrentUser, require_write_permission
from app.core.calls_sync import justcall_scheduler, rematch_calls, tickets_take_units, units_by_number
from app.core.justcall import JustCallError
from app.core.kea_search import like_pattern
from app.core.units import account_property, format_phone, normalize_phone
from app.models import User
from app.models.call import Call
from app.models.site import Site, site_label
from app.models.ticket import Ticket
from app.models.unit import Unit, UnitContact

router = APIRouter()

CustomerEditor = Annotated[User | None, Depends(require_write_permission("customers:write"))]


class CallUnit(BaseModel):
    id: int
    unit: str
    name: str
    site_id: int
    site_name: str
    reason: str | None = None    # on a candidate: "note" (the agent's note names the unit) or "number"


class CallTicket(BaseModel):
    id: int
    identifier: str
    title: str
    done: bool


class CallResponse(BaseModel):
    id: int
    direction: str                      # incoming | outgoing
    call_type: str                      # answered, missed, voicemail, abandoned
    contact_number: str | None = None   # digits
    contact_number_display: str | None = None
    contact_name: str | None = None     # the name saved in JustCall, if any
    line_name: str | None = None
    agent_name: str | None = None
    started_at: datetime
    duration_seconds: int
    talk_seconds: int
    disposition: str | None = None
    notes: str | None = None
    recording_url: str | None = None
    voicemail_text: str | None = None
    summary: str | None = None
    transcript: str | None = None
    sentiment: str | None = None
    unit: CallUnit | None = None
    match_source: str | None = None     # auto | manual | cleared (a person took the unit off)
    ignored: bool = False
    candidates: list[CallUnit] = []     # for a call without a unit: units named in its notes, then units its number is recorded at
    noted_account: str | None = None    # the account its notes name that rosctl has no unit for
    ticket: CallTicket | None = None    # the ticket this call is about, if one was opened
    open_ticket: CallTicket | None = None   # for a call with no ticket: the latest open one for its unit or its number


class CallList(BaseModel):
    calls: list[CallResponse]
    total: int            # matching the filters
    needs_unit: int       # across everything: calls with no unit that were not set aside
    suggested: int        # of those, how many have a unit suggested by the agent's notes
    last_sync: datetime | None = None
    sync_error: str | None = None


class Caller(BaseModel):
    """One number that still needs a unit, with all its waiting calls rolled up."""
    contact_number: str
    contact_number_display: str | None = None
    contact_name: str | None = None
    calls: int
    incoming: int
    last_call_at: datetime
    last_call_id: int                   # the call to assign or set aside; the rest of the number's calls follow
    last_note: str | None = None        # the most recent agent note among them
    candidates: list[CallUnit] = []
    noted_account: str | None = None    # the account the notes name that rosctl has no unit for


class CallerList(BaseModel):
    callers: list[Caller]
    total: int                          # numbers waiting
    calls: int                          # calls those numbers account for


class MissingProperty(BaseModel):
    """A property whose accounts agents name in notes, but which has no units in rosctl."""
    property: str                       # "Essex", from accounts like "EssexUnit216"
    accounts: int                       # distinct accounts named
    numbers: int                        # distinct callers
    calls: int
    last_call_at: datetime
    examples: list[str] = []


class CallStats(BaseModel):
    days: int
    calls: int
    incoming: int
    answered: int             # incoming calls that reached an agent
    missed: int               # incoming calls that did not: missed, abandoned, voicemail
    voicemails: int
    waiting_numbers: int      # numbers that still need a unit (all time; not narrowed to a site)
    waiting_calls: int


class Callback(BaseModel):
    """A caller nobody has spoken to since they last rang without getting through."""
    contact_number: str
    contact_number_display: str | None = None
    contact_name: str | None = None
    missed: int                         # incoming calls that did not connect since the last conversation
    last_missed_at: datetime
    last_call_id: int                   # the latest of those calls
    kind: str                           # its type: voicemail, abandoned, missed
    line_name: str | None = None
    voicemail_text: str | None = None   # the latest voicemail among them
    attempts: int                       # outgoing calls since then that did not connect
    last_attempt_at: datetime | None = None
    unit: CallUnit | None = None


class CallbackList(BaseModel):
    callbacks: list[Callback]
    total: int
    days: int


class PropertyCalls(BaseModel):
    """One property's share of the calls: where the support load is coming from."""
    site_id: int | None = None          # None for a property agents name that has no units in rosctl
    name: str                           # "Liberty Terrace (000017)", or "Essex" from the notes
    search: str                         # what to search the call list for to see these calls
    calls: int
    numbers: int                        # distinct callers
    missed: int                         # incoming calls that did not connect
    last_day: int                       # calls in the last 24 hours
    busy: bool                          # the last 24 hours are well above this property's usual day
    last_call_at: datetime
    devices: int = 0                    # the site's devices in service
    devices_offline: int = 0            # of those, offline now: a likely cause when the calls pile up


class PropertyCallList(BaseModel):
    properties: list[PropertyCalls]
    days: int | None
    calls: int                          # calls in the period, set-aside ones left out
    unattributed: int                   # of those, calls no property can be told for


class SupportSummary(BaseModel):
    """The support desk at a glance, for the dashboard."""
    calls_last_day: int
    missed_last_day: int                # incoming calls in the last 24 hours that did not connect
    callbacks: int                      # callers from the last 7 days nobody has reached
    waiting_numbers: int                # numbers that still need a unit
    suggested_numbers: int              # of those, numbers with a unit suggested by a note
    open_tickets: int
    unassigned_tickets: int
    busy_properties: list[str] = []     # properties having an unusual day


class CallbackDoneBody(BaseModel):
    contact_number: str = Field(..., min_length=3, max_length=40)
    done: bool = True


class AssignBody(BaseModel):
    unit_id: int | None = None                        # None takes the unit off the call
    contact_name: str | None = Field(None, max_length=150)
    remember_number: bool = True                      # save the number on the unit so later calls match
    whole_number: bool = False                        # also give this unit to every waiting call from the number


class IgnoreBody(BaseModel):
    ignored: bool


class ConfirmedSuggestions(BaseModel):
    numbers: int          # numbers whose waiting calls all point at one unit
    calls: int            # waiting calls those numbers account for
    left: int             # numbers with a suggestion that is not clear-cut; a person decides those
    applied: bool         # False for a dry run


async def _units(db, unit_ids: set[int]) -> dict[int, CallUnit]:
    if not unit_ids:
        return {}
    rows = (await db.execute(select(Unit, site_label()).join(Site, Site.id == Unit.site_id).where(Unit.id.in_(unit_ids)))).all()
    return {u.id: CallUnit(id=u.id, unit=u.unit, name=u.name, site_id=u.site_id, site_name=site) for u, site in rows}


async def _responses(db, calls: list[Call]) -> list[CallResponse]:
    waiting = {c.contact_number for c in calls if c.unit_id is None and c.contact_number}
    by_number = await units_by_number(db, waiting)
    suggested = {c.id: c.suggested_unit_id for c in calls if c.unit_id is None and c.suggested_unit_id}
    units = await _units(
        db, {c.unit_id for c in calls if c.unit_id} | {i for ids in by_number.values() for i in ids} | set(suggested.values())
    )
    ticket_ids = {c.ticket_id for c in calls if c.ticket_id}
    tickets = {}
    if ticket_ids:
        tickets = {t.id: CallTicket(id=t.id, identifier=t.identifier, title=t.title, done=t.done)
                   for t in (await db.execute(select(Ticket).where(Ticket.id.in_(ticket_ids)))).scalars()}
    # Open tickets a call without one may belong to: the unit's first, then the number's; latest wins
    loose = [c for c in calls if c.ticket_id is None and not c.ignored and (c.unit_id or c.contact_number)]
    open_by_unit: dict[int, CallTicket] = {}
    open_by_number: dict[str, CallTicket] = {}
    if loose:
        for t in (await db.execute(
            select(Ticket).where(Ticket.done.is_(False), or_(
                Ticket.unit_id.in_({c.unit_id for c in loose if c.unit_id}),
                Ticket.contact_number.in_({c.contact_number for c in loose if c.contact_number}),
            )).order_by(Ticket.updated_at.desc())
        )).scalars():
            found = CallTicket(id=t.id, identifier=t.identifier, title=t.title, done=False)
            if t.unit_id:
                open_by_unit.setdefault(t.unit_id, found)
            if t.contact_number:
                open_by_number.setdefault(t.contact_number, found)
    loose_ids = {c.id for c in loose}
    out = []
    for c in calls:
        candidates = []
        if c.unit_id is None:
            from_note = [suggested[c.id]] if suggested.get(c.id) in units else []
            from_number = [i for i in by_number.get(c.contact_number or "", []) if i in units and i not in from_note]
            candidates = [units[i].model_copy(update={"reason": "note"}) for i in from_note]
            candidates += [units[i].model_copy(update={"reason": "number"}) for i in from_number]
        out.append(CallResponse(
            id=c.id, direction=c.direction, call_type=c.call_type, contact_number=c.contact_number,
            contact_number_display=format_phone(c.contact_number), contact_name=c.contact_name, line_name=c.line_name,
            agent_name=c.agent_name, started_at=c.started_at, duration_seconds=c.duration_seconds, talk_seconds=c.talk_seconds,
            disposition=c.disposition, notes=c.notes, recording_url=c.recording_url, voicemail_text=c.voicemail_text,
            summary=c.summary, transcript=c.transcript, sentiment=c.sentiment, unit=units.get(c.unit_id) if c.unit_id else None,
            match_source=c.match_source, ignored=c.ignored, candidates=candidates,
            noted_account=c.noted_account if c.unit_id is None else None, ticket=tickets.get(c.ticket_id),
            open_ticket=(open_by_unit.get(c.unit_id) or open_by_number.get(c.contact_number)) if c.id in loose_ids else None,
        ))
    return out


NEEDS_UNIT = (Call.unit_id.is_(None), Call.ignored.is_(False))


@router.get("/calls", response_model=CallList)
async def list_calls(
    db: DB, current_user: CurrentUser,
    state: str = Query("all", pattern="^(all|needs_unit|suggested|matched|ignored)$"),
    direction: str | None = Query(None, pattern="^(incoming|outgoing)$"),
    unit_id: int | None = Query(None),
    site_id: int | None = Query(None, description="Only calls of this site: by their unit, or the unit their notes suggest"),
    days: int | None = Query(None, ge=1, le=365, description="Only calls from the last N days"),
    search: str | None = Query(None, max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    """The call log, newest first."""
    conditions = []
    if state == "needs_unit":
        conditions += NEEDS_UNIT
    elif state == "suggested":
        conditions += [*NEEDS_UNIT, Call.suggested_unit_id.isnot(None)]
    elif state == "matched":
        conditions.append(Call.unit_id.isnot(None))
    elif state == "ignored":
        conditions.append(Call.ignored.is_(True))
    if direction:
        conditions.append(Call.direction == direction)
    if unit_id is not None:
        conditions.append(Call.unit_id == unit_id)
    if site_id is not None:
        # The same attribution as the By property tab, set-aside calls left out
        conditions += [Call.ignored.is_(False), func.coalesce(Call.unit_id, Call.suggested_unit_id).in_(select(Unit.id).where(Unit.site_id == site_id))]
    if days:
        conditions.append(Call.started_at >= datetime.now(timezone.utc) - timedelta(days=days))
    for word in (search or "").split():
        like = like_pattern(word)
        digits = re.sub(r"\D", "", word)
        match = [
            Call.contact_name.ilike(like, escape="\\"), Call.agent_name.ilike(like, escape="\\"), Call.notes.ilike(like, escape="\\"),
            Call.disposition.ilike(like, escape="\\"), Call.line_name.ilike(like, escape="\\"),
            Call.transcript.ilike(like, escape="\\"), Call.voicemail_text.ilike(like, escape="\\"),
            Call.unit_id.in_(select(Unit.id).join(Site, Site.id == Unit.site_id).where(or_(
                Unit.name.ilike(like, escape="\\"), Unit.unit.ilike(like, escape="\\"), Site.name.ilike(like, escape="\\"), Site.description.ilike(like, escape="\\"),
            ))),
        ]
        if len(digits) >= 3 and not re.search(r"[A-Za-z]", word):
            match.append(Call.contact_number.like(f"%{digits}%"))
        conditions.append(or_(*match))
    total = (await db.execute(select(func.count(Call.id)).where(*conditions))).scalar_one()
    needs_unit, suggested = (await db.execute(
        select(func.count(Call.id), func.count(Call.suggested_unit_id)).where(*NEEDS_UNIT)
    )).one()
    rows = (await db.execute(
        select(Call).where(*conditions).order_by(Call.started_at.desc(), Call.id.desc()).offset(skip).limit(limit)
    )).scalars().all()
    return CallList(
        calls=await _responses(db, list(rows)), total=total, needs_unit=needs_unit, suggested=suggested,
        last_sync=justcall_scheduler.last_sync, sync_error=justcall_scheduler.last_error,
    )


@router.get("/calls/callers", response_model=CallerList)
async def list_callers(
    db: DB, current_user: CurrentUser,
    search: str | None = Query(None, max_length=100),
    sort: str = Query("calls", pattern="^(calls|recent)$"),
    suggested: bool = Query(False, description="Only numbers with a unit suggested by an agent's note"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    """
    The numbers that still need a unit, busiest first: working the queue one number at a time
    clears every call from it at once.
    """
    conditions = [*NEEDS_UNIT, Call.contact_number.isnot(None)]
    for word in (search or "").split():
        like = like_pattern(word)
        digits = re.sub(r"\D", "", word)
        match = [Call.contact_name.ilike(like, escape="\\"), Call.notes.ilike(like, escape="\\"), Call.agent_name.ilike(like, escape="\\")]
        if len(digits) >= 3 and not re.search(r"[A-Za-z]", word):
            match.append(Call.contact_number.like(f"%{digits}%"))
        # A number is kept when any of its waiting calls matches the word
        conditions.append(Call.contact_number.in_(select(Call.contact_number).where(*NEEDS_UNIT, or_(*match))))
    grouped = (
        select(
            Call.contact_number, func.count(Call.id).label("calls"),
            func.count(Call.id).filter(Call.direction == "incoming").label("incoming"),
            func.max(Call.started_at).label("last_call_at"), func.max(Call.contact_name).label("contact_name"),
            func.count(Call.suggested_unit_id).label("suggestions"),
        ).where(*conditions).group_by(Call.contact_number)
    )
    if suggested:
        grouped = grouped.having(func.count(Call.suggested_unit_id) > 0)
    numbers = grouped.subquery()
    total, call_total = (await db.execute(select(func.count(), func.coalesce(func.sum(numbers.c.calls), 0)).select_from(numbers))).one()
    order = (numbers.c.calls.desc(), numbers.c.last_call_at.desc()) if sort == "calls" else (numbers.c.last_call_at.desc(),)
    rows = (await db.execute(select(numbers).order_by(*order, numbers.c.contact_number).offset(skip).limit(limit))).all()

    page_numbers = [r.contact_number for r in rows]
    waiting: dict[str, list[Call]] = {}
    if page_numbers:
        for call in (await db.execute(
            select(Call).where(*NEEDS_UNIT, Call.contact_number.in_(page_numbers)).order_by(Call.started_at.desc(), Call.id.desc())
        )).scalars():
            waiting.setdefault(call.contact_number, []).append(call)
    by_number = await units_by_number(db, set(page_numbers))
    noted = {n: list(dict.fromkeys(c.suggested_unit_id for c in calls if c.suggested_unit_id)) for n, calls in waiting.items()}
    units = await _units(db, {i for ids in by_number.values() for i in ids} | {i for ids in noted.values() for i in ids})
    callers = []
    for r in rows:
        calls = waiting.get(r.contact_number, [])
        if not calls:
            continue
        from_note = [i for i in noted.get(r.contact_number, []) if i in units]
        from_number = [i for i in by_number.get(r.contact_number, []) if i in units and i not in from_note]
        callers.append(Caller(
            contact_number=r.contact_number, contact_number_display=format_phone(r.contact_number), contact_name=r.contact_name,
            calls=r.calls, incoming=r.incoming, last_call_at=r.last_call_at, last_call_id=calls[0].id,
            last_note=next((c.notes for c in calls if c.notes), None),
            noted_account=next((c.noted_account for c in calls if c.noted_account), None),
            candidates=[units[i].model_copy(update={"reason": "note"}) for i in from_note]
            + [units[i].model_copy(update={"reason": "number"}) for i in from_number],
        ))
    return CallerList(callers=callers, total=total, calls=call_total)


async def waiting_callbacks(db, days: int, now: datetime | None = None) -> list[Callback]:
    """
    Callers to ring back: numbers with an incoming call in the last `days` that did not connect,
    and no conversation (a connected call either way) after it. Most recent first. Calls set
    aside are left out, and so are calls marked done (the caller was reached another way);
    outgoing calls that did not connect count as attempts.
    """
    since = (now or datetime.now(timezone.utc)) - timedelta(days=days)
    numbers = select(Call.contact_number).where(
        Call.direction == "incoming", Call.call_type != "answered", Call.ignored.is_(False),
        Call.contact_number.isnot(None), Call.started_at >= since, Call.callback_done_at.is_(None),
    ).distinct()
    by_number: dict[str, list[Call]] = {}
    for call in (await db.execute(
        select(Call).where(Call.contact_number.in_(numbers), Call.ignored.is_(False), Call.started_at >= since)
        .order_by(Call.started_at.desc(), Call.id.desc())
    )).scalars():
        by_number.setdefault(call.contact_number, []).append(call)
    waiting = []
    for number, calls in by_number.items():                       # each list is newest first
        spoken = next((i for i, c in enumerate(calls) if c.call_type == "answered"), len(calls))
        recent = calls[:spoken]                                    # everything since the last conversation
        missed = [c for c in recent if c.direction == "incoming" and c.callback_done_at is None]
        if not missed:
            continue
        attempts = [c for c in recent if c.direction == "outgoing" and c.started_at > missed[0].started_at]
        waiting.append((missed, attempts, calls))
    units = await _units(db, {c.unit_id for missed, _, calls in waiting for c in calls if c.unit_id})
    result = []
    for missed, attempts, calls in waiting:
        last = missed[0]
        unit_id = next((c.unit_id for c in calls if c.unit_id), None)
        result.append(Callback(
            contact_number=last.contact_number, contact_number_display=format_phone(last.contact_number),
            contact_name=next((c.contact_name for c in calls if c.contact_name), None),
            missed=len(missed), last_missed_at=last.started_at, last_call_id=last.id, kind=last.call_type, line_name=last.line_name,
            voicemail_text=next((c.voicemail_text for c in missed if c.voicemail_text), None),
            attempts=len(attempts), last_attempt_at=attempts[0].started_at if attempts else None,
            unit=units.get(unit_id) if unit_id else None,
        ))
    result.sort(key=lambda c: c.last_missed_at, reverse=True)
    return result


def callback_matches(callback: Callback, search: str | None) -> bool:
    """Every word of the search is in the caller's number (digits, however spaced), name, unit, line or voicemail."""
    words = (search or "").split()
    if not words:
        return True
    unit = f"{callback.unit.name} unit {callback.unit.unit} {callback.unit.site_name}" if callback.unit else ""
    text = " ".join(filter(None, [callback.contact_name, callback.line_name, callback.voicemail_text, callback.kind, unit])).lower()
    digits = re.sub(r"\D", "", search or "")
    if len(digits) >= 3 and not re.search(r"[A-Za-z]", search or ""):
        return digits in callback.contact_number
    return all(word.lower() in text for word in words)


@router.get("/calls/callbacks", response_model=CallbackList)
async def list_callbacks(
    db: DB, current_user: CurrentUser,
    days: int = Query(7, ge=1, le=90),
    search: str | None = Query(None, max_length=100, description="Part of the number, the caller's name, the unit or the voicemail"),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    """Callers who rang without getting through and have not been spoken to since (see waiting_callbacks)."""
    waiting = [c for c in await waiting_callbacks(db, days) if callback_matches(c, search)]
    return CallbackList(callbacks=waiting[skip:skip + limit], total=len(waiting), days=days)


BUSY_AT_LEAST, BUSY_TIMES_USUAL = 5, 3


@router.get("/calls/by-property", response_model=PropertyCallList)
async def calls_by_property(
    db: DB, current_user: CurrentUser,
    days: int | None = Query(None, ge=1, le=365, description="Period; leave out for all time"),
):
    """
    Calls per property, busiest first. A call counts for the site of its unit, or of the unit its
    notes suggest; failing both, for the property of the account its notes name (one with no
    units in rosctl yet). `busy` marks a property whose last 24 hours are at least three times
    its daily average over the period, and at least five calls.
    """
    now = datetime.now(timezone.utc)
    conditions = [Call.ignored.is_(False)]
    if days:
        conditions.append(Call.started_at >= now - timedelta(days=days))
    day_ago = now - timedelta(days=1)
    missed = and_(Call.direction == "incoming", Call.call_type != "answered")
    counts = (
        func.count(Call.id), func.count(func.distinct(Call.contact_number)), func.count(Call.id).filter(missed),
        func.count(Call.id).filter(Call.started_at >= day_ago), func.max(Call.started_at), func.min(Call.started_at),
    )
    site_rows = (await db.execute(
        select(Site.id, Site.name, site_label(), *counts)
        .join(Unit, Unit.id == func.coalesce(Call.unit_id, Call.suggested_unit_id)).join(Site, Site.id == Unit.site_id)
        .where(*conditions).group_by(Site.id, Site.name, Site.description)
    )).all()
    noted_rows = (await db.execute(
        select(Call.noted_account, *counts)
        .where(*conditions, Call.unit_id.is_(None), Call.suggested_unit_id.is_(None), Call.noted_account.isnot(None))
        .group_by(Call.noted_account)
    )).all()
    total = (await db.execute(select(func.count(Call.id)).where(*conditions))).scalar_one()

    def busy(calls: int, last_day: int, first) -> bool:
        span = max((now - first).total_seconds() / 86400, 1.0) if not days else float(days)
        return last_day >= BUSY_AT_LEAST and last_day >= BUSY_TIMES_USUAL * calls / span

    # The network's side of the story: devices in service at each site, and how many are offline
    from app.api.devices import IN_SERVICE
    from app.models import Device
    device_counts = {
        site_id: (total, offline) for site_id, total, offline in (await db.execute(
            select(Device.site_id, func.count(Device.id), func.count(Device.id).filter(Device.status == "offline"))
            .where(IN_SERVICE, Device.site_id.in_([row[0] for row in site_rows])).group_by(Device.site_id)
        )).all()
    }
    properties = [
        PropertyCalls(site_id=site_id, name=label, search=code, calls=calls, numbers=numbers, missed=miss, last_day=last_day,
                      busy=busy(calls, last_day, first), last_call_at=last,
                      devices=device_counts.get(site_id, (0, 0))[0], devices_offline=device_counts.get(site_id, (0, 0))[1])
        for site_id, code, label, calls, numbers, miss, last_day, last, first in site_rows
    ]
    # Accounts with no unit, grouped by the property part of the name, ignoring case. Callers are
    # counted per account, so one who is noted under two accounts of a property counts twice.
    grouped: dict[str, dict] = {}
    for account, calls, numbers, miss, last_day, last, first in noted_rows:
        name = account_property(account)
        entry = grouped.setdefault(name.lower(), {"name": name, "calls": 0, "numbers": 0, "missed": 0, "last_day": 0, "last": last, "first": first})
        entry["calls"] += calls
        entry["numbers"] += numbers
        entry["missed"] += miss
        entry["last_day"] += last_day
        entry["last"], entry["first"] = max(entry["last"], last), min(entry["first"], first)
    properties += [
        PropertyCalls(name=e["name"], search=e["name"], calls=e["calls"], numbers=e["numbers"], missed=e["missed"], last_day=e["last_day"],
                      busy=busy(e["calls"], e["last_day"], e["first"]), last_call_at=e["last"])
        for e in grouped.values()
    ]
    properties.sort(key=lambda p: (-p.calls, p.name.lower()))
    return PropertyCallList(properties=properties, days=days, calls=total, unattributed=total - sum(p.calls for p in properties))


@router.post("/calls/callbacks/done")
async def mark_callback_done(body: CallbackDoneBody, db: DB, current_user: CustomerEditor):
    """
    Take a caller off the Call back list because they were reached another way (a text, in
    person): marks the number's calls so far that did not connect. A later missed call puts
    the caller back. `done: false` undoes it.
    """
    number = normalize_phone(body.contact_number)
    if number is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Not a phone number")
    now = datetime.now(timezone.utc)
    result = await db.execute(
        update(Call).where(
            Call.contact_number == number, Call.direction == "incoming", Call.call_type != "answered",
            Call.callback_done_at.is_(None) if body.done else Call.callback_done_at.isnot(None),
        ).values(callback_done_at=now if body.done else None)
    )
    await db.commit()
    return {"calls": result.rowcount}


@router.get("/calls/support-summary", response_model=SupportSummary)
async def support_summary(db: DB, current_user: CurrentUser):
    """Today's support load in a few figures: calls, callers to ring back, numbers to place, tickets."""
    day_ago = datetime.now(timezone.utc) - timedelta(days=1)
    calls_last_day, missed_last_day = (await db.execute(select(
        func.count(Call.id), func.count(Call.id).filter(Call.direction == "incoming", Call.call_type != "answered"),
    ).where(Call.started_at >= day_ago, Call.ignored.is_(False)))).one()
    waiting_numbers, suggested_numbers = (await db.execute(select(
        func.count(func.distinct(Call.contact_number)),
        func.count(func.distinct(Call.contact_number)).filter(Call.suggested_unit_id.isnot(None)),
    ).where(*NEEDS_UNIT))).one()
    open_tickets, unassigned_tickets = (await db.execute(select(
        func.count(Ticket.id), func.count(Ticket.id).filter(Ticket.assignee_id.is_(None)),
    ).where(Ticket.done.is_(False)))).one()
    by_property = await calls_by_property(db=db, current_user=current_user, days=30)
    return SupportSummary(
        calls_last_day=calls_last_day, missed_last_day=missed_last_day, callbacks=len(await waiting_callbacks(db, 7)),
        waiting_numbers=waiting_numbers, suggested_numbers=suggested_numbers,
        open_tickets=open_tickets, unassigned_tickets=unassigned_tickets,
        busy_properties=[p.name for p in by_property.properties if p.busy],
    )


@router.get("/calls/stats", response_model=CallStats)
async def call_stats(
    db: DB, current_user: CurrentUser,
    days: int = Query(7, ge=1, le=365),
    site_id: int | None = Query(None, description="Only calls matched to this site's units"),
):
    """Call volume over the last N days, and how much is still waiting for a unit."""
    conditions = [Call.started_at >= datetime.now(timezone.utc) - timedelta(days=days), Call.ignored.is_(False)]
    if site_id is not None:
        conditions.append(Call.unit_id.in_(select(Unit.id).where(Unit.site_id == site_id)))
    incoming = Call.direction == "incoming"
    calls, incoming_count, answered, voicemails = (await db.execute(select(
        func.count(Call.id), func.count(Call.id).filter(incoming),
        func.count(Call.id).filter(incoming, Call.call_type == "answered"),
        func.count(Call.id).filter(incoming, Call.call_type == "voicemail"),
    ).where(*conditions))).one()
    waiting_calls, waiting_numbers = (await db.execute(
        select(func.count(Call.id), func.count(func.distinct(Call.contact_number))).where(*NEEDS_UNIT)
    )).one()
    return CallStats(
        days=days, calls=calls, incoming=incoming_count, answered=answered, missed=incoming_count - answered, voicemails=voicemails,
        waiting_numbers=waiting_numbers, waiting_calls=waiting_calls,
    )


@router.get("/calls/missing-units", response_model=list[MissingProperty])
async def list_missing_units(db: DB, current_user: CurrentUser):
    """
    Accounts named in the notes of waiting calls that have no unit in rosctl, grouped by
    property and busiest first: which properties to add to NetBox to clear the most calls.
    """
    rows = (await db.execute(
        select(Call.noted_account, func.count(Call.id), func.count(func.distinct(Call.contact_number)), func.max(Call.started_at))
        .where(*NEEDS_UNIT, Call.noted_account.isnot(None)).group_by(Call.noted_account)
    )).all()
    # Agents do not capitalise consistently, so properties and accounts are grouped ignoring case
    grouped: dict[str, dict] = {}
    for account, calls, numbers, last in rows:
        name = account_property(account)
        entry = grouped.setdefault(name.lower(), {"property": name, "accounts": {}, "numbers": 0, "calls": 0, "last": last})
        entry["accounts"].setdefault(account.lower(), account)
        entry["numbers"] += numbers
        entry["calls"] += calls
        entry["last"] = max(entry["last"], last)
    return [
        MissingProperty(property=e["property"], accounts=len(e["accounts"]), numbers=e["numbers"], calls=e["calls"],
                        last_call_at=e["last"], examples=sorted(e["accounts"].values())[:3])
        for e in sorted(grouped.values(), key=lambda e: (-e["calls"], e["property"].lower()))
    ]


@router.post("/calls/sync")
async def sync_calls_now(current_user: CurrentAdmin):
    """Read JustCall now instead of waiting for the next sync."""
    try:
        result = await justcall_scheduler.sync_now()
    except JustCallError as error:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error))
    if result is None:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="JustCall is not enabled, or its API key and secret are not saved")
    return result


@router.post("/calls/confirm-suggestions", response_model=ConfirmedSuggestions)
async def confirm_suggestions(db: DB, current_user: CustomerEditor, dry_run: bool = Query(False, description="Count only; change nothing")):
    """
    Confirm, in one go, every suggestion that is clear-cut: a number whose waiting calls' notes
    name one unit and nothing else. Each such number is saved on its unit and its waiting calls
    go to that unit, exactly as clicking Confirm on it would. A number whose notes name two
    units, also name an account rosctl has no unit for, or that is already recorded at a
    different unit, is left for a person.
    """
    rows = (await db.execute(
        select(Call.contact_number, Call.suggested_unit_id, Call.noted_account, Call.contact_name, Call.started_at)
        .where(*NEEDS_UNIT, Call.contact_number.isnot(None)).order_by(Call.started_at.desc())
    )).all()
    by_number: dict[str, list] = {}
    for row in rows:
        by_number.setdefault(row.contact_number, []).append(row)
    live_units = set((await db.execute(select(Unit.id).where(Unit.removed_at.is_(None)))).scalars().all())
    recorded = await units_by_number(db, set(by_number))
    clear: dict[str, int] = {}
    left = 0
    for number, calls in by_number.items():
        named = {c.suggested_unit_id for c in calls if c.suggested_unit_id}
        if not named:
            continue
        elsewhere = set(recorded.get(number, [])) - named
        if len(named) == 1 and named <= live_units and not elsewhere and not any(c.noted_account for c in calls):
            clear[number] = next(iter(named))
        else:
            left += 1
    result = ConfirmedSuggestions(numbers=len(clear), calls=sum(len(by_number[n]) for n in clear), left=left, applied=not dry_run)
    if dry_run or not clear:
        return result
    known = {(c.unit_id, c.phone): c for c in (await db.execute(
        select(UnitContact).where(UnitContact.phone.in_(clear))
    )).scalars()}
    now = datetime.now(timezone.utc)
    for number, unit_id in clear.items():
        contact = known.get((unit_id, number))
        if contact is None:
            db.add(UnitContact(unit_id=unit_id, name=next((c.contact_name for c in by_number[number] if c.contact_name), None), phone=number, source="call"))
        else:
            contact.confirmed_at = now
        await db.execute(
            update(Call).where(Call.contact_number == number, Call.unit_id.is_(None), Call.ignored.is_(False))
            .values(unit_id=unit_id, match_source="manual")
        )
    await db.flush()
    await tickets_take_units(db)
    await db.commit()
    return result


async def _get_call(db, call_id: int) -> Call:
    call = (await db.execute(select(Call).where(Call.id == call_id))).scalar_one_or_none()
    if call is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Call not found")
    return call


@router.post("/calls/{call_id}/assign", response_model=CallResponse)
async def assign_call(call_id: int, body: AssignBody, db: DB, current_user: CustomerEditor):
    """
    Say which unit a call was with. With `remember_number` the number is saved on the unit (or
    confirmed again if it is already there), and the other calls from it that were still waiting
    follow. `unit_id: null` takes the unit off this call only.
    """
    call = await _get_call(db, call_id)
    if body.unit_id is None:
        # "cleared" keeps the sync from matching the call to the number's unit again
        call.unit_id, call.match_source = None, "cleared"
        await db.commit()
        return (await _responses(db, [call]))[0]
    unit = (await db.execute(select(Unit).where(Unit.id == body.unit_id))).scalar_one_or_none()
    if unit is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unit not found")
    call.unit_id, call.match_source, call.ignored = unit.id, "manual", False
    name = (body.contact_name or "").strip() or None
    if body.remember_number and call.contact_number:
        contact = (await db.execute(
            select(UnitContact).where(UnitContact.unit_id == unit.id, UnitContact.phone == call.contact_number)
        )).scalars().first()
        if contact is None:
            db.add(UnitContact(unit_id=unit.id, name=name or call.contact_name, phone=call.contact_number, source="call"))
        else:
            contact.name, contact.confirmed_at = name or contact.name, datetime.now(timezone.utc)
        # The number is a customer's after all: its other calls come out of set-aside, or every
        # later call from it would arrive set aside
        await db.execute(
            update(Call).where(Call.contact_number == call.contact_number, Call.unit_id.is_(None), Call.ignored.is_(True)).values(ignored=False)
        )
        await db.flush()
        await rematch_calls(db, {call.contact_number})
    if body.whole_number and call.contact_number:
        await db.execute(
            update(Call).where(Call.contact_number == call.contact_number, Call.unit_id.is_(None), Call.ignored.is_(False))
            .values(unit_id=unit.id, match_source="manual")
        )
    await db.flush()
    await tickets_take_units(db)
    await db.commit()
    await db.refresh(call)
    return (await _responses(db, [call]))[0]


@router.post("/calls/{call_id}/ignore", response_model=CallResponse)
async def ignore_call(call_id: int, body: IgnoreBody, db: DB, current_user: CustomerEditor):
    """
    Set a call aside as not a customer's (a vendor, a wrong number), with every other call from
    the same number that has no unit; later calls from the number are set aside as they arrive.
    """
    call = await _get_call(db, call_id)
    call.ignored = body.ignored
    if body.ignored:
        call.unit_id, call.match_source = None, None
    if call.contact_number:
        await db.execute(
            update(Call).where(Call.contact_number == call.contact_number, Call.unit_id.is_(None)).values(ignored=body.ignored)
        )
    if not body.ignored:
        await db.flush()
        await rematch_calls(db, {call.contact_number} if call.contact_number else set())
    await db.commit()
    await db.refresh(call)
    return (await _responses(db, [call]))[0]
