"""Tickets: support work on a unit, stored as tasks in Vikunja."""
import re
from datetime import datetime, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, select

from app.api.calls import CallResponse, CallUnit, _get_call, _responses, _units
from app.api.deps import DB, CurrentAdmin, CurrentUser, require_write_permission
from app.core.kea_search import like_pattern
from app.core.tickets_sync import apply_task, ticket_scheduler, vikunja_client, vikunja_settings
from app.core.units import format_phone, normalize_phone
from app.core.vikunja import DEFAULT_PRIORITY, PRIORITIES, VikunjaClient, VikunjaError, html_to_text, parse_comment, parse_task, text_to_html
from app.models import User
from app.models.call import Call
from app.models.ticket import Ticket
from app.models.unit import Unit

router = APIRouter()

TicketEditor = Annotated[User | None, Depends(require_write_permission("tickets:write"))]


class TicketUser(BaseModel):
    id: int
    username: str


class TicketResponse(BaseModel):
    id: int
    identifier: str                     # Vikunja's number for it, "TKT-12"
    title: str
    done: bool
    priority: int                       # 1 low, 2 normal, 3 high, 4 urgent
    priority_label: str
    unit: CallUnit | None = None
    contact_number: str | None = None   # digits
    contact_number_display: str | None = None
    contact_name: str | None = None
    assignee: TicketUser | None = None
    created_by: str | None = None
    opened_at: datetime
    updated_at: datetime
    closed_at: datetime | None = None
    calls: int = 0                      # calls linked to it


class TicketComment(BaseModel):
    id: int
    author: str
    text: str
    created_at: datetime | None = None


class TicketDetail(TicketResponse):
    details: str = ""
    comments: list[TicketComment] = []
    linked_calls: list[CallResponse] = []
    vikunja_url: str | None = None      # the same ticket in Vikunja's own pages


class TicketList(BaseModel):
    tickets: list[TicketResponse]
    total: int               # matching the filters
    open: int                # across everything
    mine: int                # open and assigned to the person asking
    unassigned: int          # open with nobody on it
    enabled: bool            # False until Vikunja is set up in Settings
    last_sync: datetime | None = None
    sync_error: str | None = None


class TicketCreate(BaseModel):
    title: str = Field(min_length=1, max_length=250)
    details: str | None = Field(None, max_length=20000)
    priority: int = Field(DEFAULT_PRIORITY, ge=1, le=4)
    unit_id: int | None = None
    call_id: int | None = None           # the call it is opened from; the unit and caller default to the call's
    assignee_id: int | None = None
    contact_number: str | None = Field(None, max_length=32)
    contact_name: str | None = Field(None, max_length=150)


class TicketUpdate(BaseModel):
    """Only the fields sent are changed; `assignee_id` and `unit_id` can be sent as null to clear them."""
    title: str | None = Field(None, min_length=1, max_length=250)
    details: str | None = Field(None, max_length=20000)
    priority: int | None = Field(None, ge=1, le=4)
    done: bool | None = None
    assignee_id: int | None = None
    unit_id: int | None = None
    contact_number: str | None = Field(None, max_length=32)
    contact_name: str | None = Field(None, max_length=150)


class CommentBody(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    close: bool = False                  # close the ticket with this comment


class CallTicketBody(BaseModel):
    ticket_id: int | None = None         # null takes the call off its ticket


def _unavailable(error: VikunjaError) -> HTTPException:
    return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(error))


async def _client(db) -> VikunjaClient:
    client = await vikunja_client(db)
    if client is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tickets are not set up yet: add Vikunja in Settings")
    return client


async def _get_ticket(db, ticket_id: int) -> Ticket:
    ticket = (await db.execute(select(Ticket).where(Ticket.id == ticket_id))).scalar_one_or_none()
    if ticket is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")
    return ticket


async def _check_unit(db, unit_id: int | None) -> None:
    if unit_id is not None and (await db.execute(select(Unit.id).where(Unit.id == unit_id))).scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Unit not found")


async def _check_assignee(db, user_id: int | None) -> None:
    if user_id is None:
        return
    found = (await db.execute(select(User.id).where(User.id == user_id, User.is_active.is_(True)))).scalar_one_or_none()
    if found is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")


async def _ticket_responses(db, tickets: list[Ticket]) -> list[TicketResponse]:
    units = await _units(db, {t.unit_id for t in tickets if t.unit_id})
    user_ids = {i for t in tickets for i in (t.assignee_id, t.created_by_id) if i}
    users = dict((await db.execute(select(User.id, User.username).where(User.id.in_(user_ids)))).all()) if user_ids else {}
    counts = {}
    if tickets:
        counts = dict((await db.execute(
            select(Call.ticket_id, func.count()).where(Call.ticket_id.in_([t.id for t in tickets])).group_by(Call.ticket_id)
        )).all())
    return [TicketResponse(
        id=t.id, identifier=t.identifier, title=t.title, done=t.done, priority=t.priority,
        priority_label=PRIORITIES.get(t.priority, "normal"), unit=units.get(t.unit_id) if t.unit_id else None,
        contact_number=t.contact_number, contact_number_display=format_phone(t.contact_number), contact_name=t.contact_name,
        assignee=TicketUser(id=t.assignee_id, username=users[t.assignee_id]) if t.assignee_id in users else None,
        created_by=users.get(t.created_by_id), opened_at=t.opened_at, updated_at=t.updated_at, closed_at=t.closed_at,
        calls=counts.get(t.id, 0),
    ) for t in tickets]


async def _detail(db, ticket: Ticket, client: VikunjaClient, task: dict | None = None) -> TicketDetail:
    """
    The ticket with its text and comments read from Vikunja, refreshing rosctl's copy on the way.
    With `task` (the task as Vikunja just returned it, for a ticket opened a moment ago) nothing
    is read again.
    """
    try:
        comments = [] if task is not None else None
        if task is None:
            task = await client.get_task(ticket.vikunja_task_id)
            comments = await client.list_comments(ticket.vikunja_task_id)
    except VikunjaError as error:
        if error.not_found:
            # Only a Vikunja that still answers for the project can say the task is gone: a wrong
            # address answers 404 for everything, and must not cost the ticket its unit and calls
            try:
                await client.test()
            except VikunjaError:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="Vikunja did not find this ticket and its project could not be read either: check the Vikunja address in Settings",
                ) from None
            await db.delete(ticket)
            await db.commit()
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="This ticket was deleted in Vikunja") from None
        raise _unavailable(error) from None
    fields = parse_task(task)
    if fields and apply_task(ticket, fields):
        await db.commit()
        await db.refresh(ticket)
    calls = (await db.execute(select(Call).where(Call.ticket_id == ticket.id).order_by(Call.started_at.desc()).limit(100))).scalars().all()
    saved = await vikunja_settings(db)
    base = (await _ticket_responses(db, [ticket]))[0]
    return TicketDetail(
        **base.model_dump(), details=html_to_text(task.get("description")),
        comments=[TicketComment(**parse_comment(row)) for row in comments],
        linked_calls=await _responses(db, list(calls)),
        vikunja_url=f"{saved['url']}/tasks/{ticket.vikunja_task_id}" if saved["url"] else None,
    )


OPEN = Ticket.done.is_(False)


@router.get("/tickets", response_model=TicketList)
async def list_tickets(
    db: DB, current_user: CurrentUser,
    state: Literal["open", "closed", "all"] = "open",
    assignee: str | None = Query(None, max_length=16, description="'me', 'none', or a user id"),
    unit_id: int | None = None,
    search: str | None = Query(None, max_length=100),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=200),
):
    """Tickets, the most pressing open ones first. Searches the title, number, caller and unit."""
    me = current_user.id if current_user else None
    conditions = []
    if state != "all":
        conditions.append(Ticket.done.is_(state == "closed"))
    if assignee == "me":
        conditions.append(Ticket.assignee_id == me if me is not None else Ticket.id.is_(None))
    elif assignee == "none":
        conditions.append(Ticket.assignee_id.is_(None))
    elif assignee and assignee.isdigit():
        conditions.append(Ticket.assignee_id == int(assignee))
    if unit_id is not None:
        conditions.append(Ticket.unit_id == unit_id)
    for word in (search or "").split():
        like = like_pattern(word)
        digits = re.sub(r"\D", "", word)
        match = [
            Ticket.title.ilike(like, escape="\\"), Ticket.identifier.ilike(like, escape="\\"), Ticket.contact_name.ilike(like, escape="\\"),
            Ticket.unit_id.in_(select(Unit.id).where(or_(Unit.name.ilike(like, escape="\\"), Unit.description.ilike(like, escape="\\")))),
        ]
        if len(digits) >= 3 and not re.search(r"[A-Za-z]", word):
            match.append(Ticket.contact_number.like(f"%{digits}%"))
        conditions.append(or_(*match))
    total = (await db.execute(select(func.count()).select_from(Ticket).where(*conditions))).scalar_one()
    order = (Ticket.done, Ticket.priority.desc(), Ticket.opened_at.desc()) if state != "closed" else (Ticket.closed_at.desc().nullslast(),)
    rows = (await db.execute(select(Ticket).where(*conditions).order_by(*order, Ticket.id.desc()).offset(skip).limit(limit))).scalars().all()
    counts = (await db.execute(select(
        func.count().filter(OPEN),
        func.count().filter(OPEN, Ticket.assignee_id == me) if me is not None else func.count().filter(Ticket.id.is_(None)),
        func.count().filter(OPEN, Ticket.assignee_id.is_(None)),
    ).select_from(Ticket))).one()
    return TicketList(
        tickets=await _ticket_responses(db, list(rows)), total=total, open=counts[0], mine=counts[1], unassigned=counts[2],
        enabled=await vikunja_client(db) is not None, last_sync=ticket_scheduler.last_sync, sync_error=ticket_scheduler.last_error,
    )


@router.get("/tickets/assignees", response_model=list[TicketUser])
async def list_assignees(db: DB, current_user: CurrentUser):
    """The people a ticket can be given to."""
    rows = (await db.execute(select(User.id, User.username).where(User.is_active.is_(True)).order_by(func.lower(User.username)))).all()
    return [TicketUser(id=i, username=name) for i, name in rows]


@router.post("/tickets/sync")
async def sync_tickets_now(current_user: CurrentAdmin):
    """Re-read every ticket from Vikunja now."""
    try:
        result = await ticket_scheduler.sync_now(everything=True)
    except VikunjaError as error:
        raise _unavailable(error) from None
    if result is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Tickets are not set up yet: add Vikunja in Settings")
    return result


@router.post("/tickets", response_model=TicketDetail, status_code=status.HTTP_201_CREATED)
async def create_ticket(body: TicketCreate, db: DB, current_user: TicketEditor):
    """Open a ticket, on its own or from a call (which is then linked to it)."""
    client = await _client(db)
    call = await _get_call(db, body.call_id) if body.call_id is not None else None
    if call is not None and call.ticket_id is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This call already has a ticket")
    # A unit left out is taken from the call; an explicit null means "no unit" (the person removed it)
    unit_id = body.unit_id if "unit_id" in body.model_fields_set else (call.unit_id if call else None)
    await _check_unit(db, unit_id)
    await _check_assignee(db, body.assignee_id)
    try:
        task = await client.create_task(body.title.strip(), body.details, body.priority)
    except VikunjaError as error:
        raise _unavailable(error) from None
    fields = parse_task(task)
    if fields is None:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="Vikunja did not return the new task")
    now = datetime.now(timezone.utc)
    ticket = Ticket(
        **{**fields, "opened_at": fields["opened_at"] or now, "updated_at": fields["updated_at"] or now},
        unit_id=unit_id, assignee_id=body.assignee_id, created_by_id=current_user.id if current_user else None,
        contact_number=normalize_phone(body.contact_number) or (call.contact_number if call else None),
        contact_name=(body.contact_name or "").strip() or (call.contact_name if call else None),
    )
    db.add(ticket)
    await db.flush()
    if call is not None:
        call.ticket_id = ticket.id
    await db.commit()
    await db.refresh(ticket)
    # Built from what Vikunja just returned: a second read failing must not report the ticket as not opened
    return await _detail(db, ticket, client, task=task)


@router.get("/tickets/{ticket_id}", response_model=TicketDetail)
async def get_ticket(ticket_id: int, db: DB, current_user: CurrentUser):
    return await _detail(db, await _get_ticket(db, ticket_id), await _client(db))


@router.put("/tickets/{ticket_id}", response_model=TicketDetail)
async def update_ticket(ticket_id: int, body: TicketUpdate, db: DB, current_user: TicketEditor):
    """Change a ticket: its text, priority and state in Vikunja; its unit, caller and assignee here."""
    ticket = await _get_ticket(db, ticket_id)
    client = await _client(db)
    sent = body.model_fields_set
    if "unit_id" in sent:
        await _check_unit(db, body.unit_id)
    if "assignee_id" in sent:
        await _check_assignee(db, body.assignee_id)
    changes = {}
    if body.title is not None:
        changes["title"] = body.title.strip()
    if body.details is not None:
        # The form always sends the text back. Unchanged text is not written: that would replace
        # a description formatted in Vikunja (lists, links, images) with plain paragraphs.
        try:
            current = html_to_text((await client.get_task(ticket.vikunja_task_id)).get("description"))
        except VikunjaError as error:
            if not error.not_found:
                raise _unavailable(error) from None
            current = None
        if current is None or body.details.strip() != (current or "").strip():
            changes["description"] = text_to_html(body.details)
    if body.priority is not None:
        changes["priority"] = body.priority
    if body.done is not None:
        changes["done"] = body.done
    if changes:
        try:
            task = await client.update_task(ticket.vikunja_task_id, **changes)
        except VikunjaError as error:
            if not error.not_found:
                raise _unavailable(error) from None
            task = None                   # deleted in Vikunja: _detail below reports it
        fields = parse_task(task) if task else None
        if fields:
            apply_task(ticket, fields)
    if "unit_id" in sent:
        ticket.unit_id = body.unit_id
    if "assignee_id" in sent:
        ticket.assignee_id = body.assignee_id
    if "contact_number" in sent:
        ticket.contact_number = normalize_phone(body.contact_number)
    if "contact_name" in sent:
        ticket.contact_name = (body.contact_name or "").strip() or None
    await db.commit()
    await db.refresh(ticket)
    return await _detail(db, ticket, client)


@router.post("/tickets/{ticket_id}/comments", response_model=TicketDetail)
async def add_comment(ticket_id: int, body: CommentBody, db: DB, current_user: TicketEditor):
    """Add a comment under the name of the person writing it, optionally closing the ticket."""
    ticket = await _get_ticket(db, ticket_id)
    client = await _client(db)
    try:
        await client.add_comment(ticket.vikunja_task_id, current_user.username if current_user else "rosctl", body.text.strip())
        if body.close and not ticket.done:
            await client.update_task(ticket.vikunja_task_id, done=True)
    except VikunjaError as error:
        if not error.not_found:
            raise _unavailable(error) from None
    return await _detail(db, ticket, client)


@router.post("/calls/{call_id}/ticket", response_model=CallResponse)
async def set_call_ticket(call_id: int, body: CallTicketBody, db: DB, current_user: TicketEditor):
    """
    Add a call to a ticket that already exists, or take it off its ticket. A ticket that had no
    unit or caller yet takes them from the call.
    """
    call = await _get_call(db, call_id)
    if body.ticket_id is not None:
        ticket = await _get_ticket(db, body.ticket_id)
        if ticket.unit_id is None and call.unit_id is not None:
            ticket.unit_id = call.unit_id
        if ticket.contact_number is None and call.contact_number:
            ticket.contact_number, ticket.contact_name = call.contact_number, ticket.contact_name or call.contact_name
    call.ticket_id = body.ticket_id
    await db.commit()
    await db.refresh(call)
    return (await _responses(db, [call]))[0]
