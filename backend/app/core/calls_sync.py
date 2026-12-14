"""
Copying JustCall's call log into rosctl and working out which unit each call was with.

A call is matched on its own when its number is recorded at exactly one unit. A number on several
units (a property manager) or on none is left for a person to pick; picking saves the number on
the unit, so the next call from it matches by itself.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, or_, select, update

from app.core.justcall import JustCallClient, JustCallError, parse_call
from app.core.units import account_in_note, account_key, units_named_in
from app.models.call import Call
from app.models.unit import Unit, UnitContact

logger = logging.getLogger(__name__)

FIRST_SYNC_DAYS = 30     # how far back the first sync reads
RESYNC_DAYS = 3          # later syncs re-read this much: notes and summaries arrive after a call ends
DEFAULT_INTERVAL = 5     # minutes
SYNCED_FIELDS = (
    "call_sid", "direction", "call_type", "contact_number", "contact_name", "justcall_number", "line_name", "agent_name",
    "started_at", "duration_seconds", "talk_seconds", "disposition", "notes", "recording_url", "voicemail_text",
    "summary", "transcript", "sentiment",
)


async def units_by_number(session, numbers: set[str]) -> dict[str, list[int]]:
    """For each number, the units (still in NetBox) it is recorded at."""
    found: dict[str, list[int]] = {}
    if numbers:
        rows = (await session.execute(
            select(UnitContact.phone, UnitContact.unit_id).join(Unit, Unit.id == UnitContact.unit_id)
            .where(UnitContact.phone.in_(numbers), Unit.removed_at.is_(None)).distinct()
        )).all()
        for phone, unit_id in rows:
            found.setdefault(phone, []).append(unit_id)
    return found


async def rematch_calls(session, numbers: set[str] | None = None) -> int:
    """
    Give every call that has no unit, and was not set aside, the unit its number now points at.
    Calls a person assigned are never changed. Returns how many calls were matched.
    """
    pending = select(Call.contact_number).where(Call.unit_id.is_(None), Call.ignored.is_(False), Call.contact_number.isnot(None))
    if numbers is not None:
        pending = pending.where(Call.contact_number.in_(numbers))
    waiting = set((await session.execute(pending.distinct())).scalars().all())
    matched = 0
    for number, unit_ids in (await units_by_number(session, waiting)).items():
        if len(unit_ids) == 1:
            result = await session.execute(
                update(Call).where(Call.contact_number == number, Call.unit_id.is_(None), Call.ignored.is_(False))
                .values(unit_id=unit_ids[0], match_source="auto")
            )
            matched += result.rowcount or 0
    return matched


async def suggest_from_notes(session) -> int:
    """
    For calls still without a unit: when the agent's notes name exactly one unit's account
    ("FedSunriseUnit101"), record it as the suggestion; when they name an account rosctl has no
    unit for, record that name instead. Returns how many calls carry a suggestion.
    """
    accounts = {
        account_key(description): unit_id
        for unit_id, description in (await session.execute(
            select(Unit.id, Unit.description).where(Unit.removed_at.is_(None), Unit.description.isnot(None))
        )).all() if len(account_key(description)) >= 5
    }
    calls = (await session.execute(
        select(Call).where(Call.unit_id.is_(None), Call.ignored.is_(False), or_(Call.notes.isnot(None), Call.suggested_unit_id.isnot(None), Call.noted_account.isnot(None)))
    )).scalars().all()
    suggested = 0
    for call in calls:
        named = units_named_in(call.notes, accounts)
        unit_id = named[0] if len(named) == 1 else None
        if call.suggested_unit_id != unit_id:
            call.suggested_unit_id = unit_id
        missing = None if named else account_in_note(call.notes)
        if missing and account_key(missing) in accounts:      # a unit after all, named in a way the word scan missed
            missing = None
        if call.noted_account != missing:
            call.noted_account = missing
        suggested += unit_id is not None
    return suggested


async def store_calls(session, rows: list[dict], since: datetime | None = None) -> dict:
    """Upsert raw JustCall rows; new calls from a number that was set aside are set aside too."""
    parsed = {}
    for row in rows:
        call = parse_call(row)
        if call and (since is None or call["started_at"] >= since):
            parsed[call["justcall_id"]] = call
    created = updated = 0
    if parsed:
        existing = {c.justcall_id: c for c in (await session.execute(select(Call).where(Call.justcall_id.in_(parsed)))).scalars()}
        new_numbers = {c["contact_number"] for i, c in parsed.items() if i not in existing and c["contact_number"]}
        set_aside = set()
        if new_numbers:
            set_aside = set((await session.execute(
                select(Call.contact_number).where(Call.contact_number.in_(new_numbers), Call.ignored.is_(True)).distinct()
            )).scalars().all())
        for justcall_id, fields in parsed.items():
            call = existing.get(justcall_id)
            if call is None:
                session.add(Call(**fields, ignored=fields["contact_number"] in set_aside))
                created += 1
            else:
                changed = False
                for name in SYNCED_FIELDS:
                    if getattr(call, name) != fields[name]:
                        setattr(call, name, fields[name])
                        changed = True
                updated += changed
        await session.flush()
    matched = await rematch_calls(session)
    return {"calls": len(parsed), "created": created, "updated": updated, "matched": matched, "suggested": await suggest_from_notes(session)}


async def sync_calls(session, client: JustCallClient) -> dict:
    """Read JustCall since the last stored call (less a few days) and store what came back."""
    now = datetime.now(timezone.utc)
    newest = (await session.execute(select(func.max(Call.started_at)))).scalar_one_or_none()
    since = now - timedelta(days=FIRST_SYNC_DAYS) if newest is None else min(newest, now) - timedelta(days=RESYNC_DAYS)
    rows = await client.list_calls(since - timedelta(days=1))
    return await store_calls(session, rows, since=since)


async def justcall_client(session) -> JustCallClient | None:
    """A client from the saved settings, or None when JustCall is off or not fully configured."""
    from app.core.netbox_scheduler import get_setting_value
    from app.core.security import decrypt_credential
    if await get_setting_value(session, "justcall_enabled", "false") != "true":
        return None
    key, secret = await get_setting_value(session, "justcall_api_key", ""), await get_setting_value(session, "justcall_api_secret", "")
    if not key or not secret:
        return None
    try:
        return JustCallClient(decrypt_credential(key), decrypt_credential(secret))
    except Exception:  # noqa: BLE001 - a secret saved under another key cannot be read
        logger.error("The saved JustCall credentials cannot be decrypted; save them again in Settings")
        return None


class JustCallScheduler:
    """Copies new calls every few minutes while JustCall is enabled."""

    def __init__(self):
        self._task: asyncio.Task | None = None
        self._lock = asyncio.Lock()
        self.last_sync: datetime | None = None
        self.last_error: str | None = None
        self.last_result: dict | None = None

    async def start(self):
        if self._task is None:
            self._task = asyncio.create_task(self._run_loop())

    async def stop(self):
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None

    async def _run_loop(self):
        from app.core.netbox_scheduler import get_setting_value
        from app.database import async_session_maker
        await asyncio.sleep(45)
        while True:
            minutes = DEFAULT_INTERVAL
            try:
                async with async_session_maker() as session:
                    try:
                        minutes = max(1, int(await get_setting_value(session, "justcall_sync_interval", str(DEFAULT_INTERVAL))))
                    except ValueError:
                        pass
                await self.sync_now()
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - the loop must survive anything
                logger.exception("JustCall sync loop error")
            await asyncio.sleep(minutes * 60)

    async def sync_now(self) -> dict | None:
        """One sync. None when JustCall is off; raises JustCallError when it could not be read."""
        from app.database import async_session_maker
        async with self._lock:
            async with async_session_maker() as session:
                client = await justcall_client(session)
                if client is None:
                    return None
                try:
                    result = await sync_calls(session, client)
                    await session.commit()
                except JustCallError as error:
                    self.last_error = str(error)
                    logger.warning("JustCall sync failed: %s", error)
                    raise
                self.last_sync, self.last_error, self.last_result = datetime.now(timezone.utc), None, result
                if result["created"] or result["matched"]:
                    logger.info("JustCall sync: %s", result)
                return result


justcall_scheduler = JustCallScheduler()
