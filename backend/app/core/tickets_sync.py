"""
Keeping rosctl's copy of the tickets in step with Vikunja.

rosctl changes Vikunja as people work, and copies back what changed there every few minutes, so
a ticket edited, closed or opened in Vikunja's own pages shows up here too. A task opened in
Vikunja directly becomes a ticket with no unit, for a person to place.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.core.vikunja import VikunjaClient, VikunjaError, parse_task
from app.models.ticket import Ticket

logger = logging.getLogger(__name__)

SYNC_MINUTES = 5
OVERLAP = timedelta(minutes=10)     # each sync re-reads this much, in case the clocks disagree
COPIED_FIELDS = ("identifier", "title", "done", "priority", "updated_at", "closed_at")


def apply_task(ticket: Ticket, fields: dict) -> bool:
    """Copy a parsed Vikunja task onto its ticket; says whether anything changed."""
    changed = False
    for name in COPIED_FIELDS:
        value = fields[name]
        if name == "updated_at" and value is None:
            continue
        if getattr(ticket, name) != value:
            setattr(ticket, name, value)
            changed = True
    return changed


async def store_tasks(session, rows: list[dict]) -> dict:
    """Upsert raw Vikunja tasks as tickets."""
    parsed = {}
    for row in rows:
        fields = parse_task(row)
        if fields:
            parsed[fields["vikunja_task_id"]] = fields
    created = updated = 0
    if parsed:
        existing = {
            t.vikunja_task_id: t
            for t in (await session.execute(select(Ticket).where(Ticket.vikunja_task_id.in_(parsed)))).scalars()
        }
        now = datetime.now(timezone.utc)
        for task_id, fields in parsed.items():
            ticket = existing.get(task_id)
            if ticket is None:
                session.add(Ticket(**{**fields, "opened_at": fields["opened_at"] or now, "updated_at": fields["updated_at"] or now}))
                created += 1
            else:
                updated += apply_task(ticket, fields)
        await session.flush()
    return {"tasks": len(parsed), "created": created, "updated": updated}


async def vikunja_settings(session) -> dict:
    from app.core.netbox_scheduler import get_setting_value
    return {
        "enabled": await get_setting_value(session, "vikunja_enabled", "false") == "true",
        "url": (await get_setting_value(session, "vikunja_url", "")).strip().rstrip("/"),
        "token": await get_setting_value(session, "vikunja_api_token", ""),
        "project_id": (await get_setting_value(session, "vikunja_project_id", "")).strip(),
    }


async def vikunja_client(session) -> VikunjaClient | None:
    """A client from the saved settings, or None when tickets are off or not fully configured."""
    from app.core.security import decrypt_credential
    saved = await vikunja_settings(session)
    if not saved["enabled"] or not saved["url"] or not saved["token"] or not saved["project_id"].isdigit():
        return None
    try:
        return VikunjaClient(saved["url"], decrypt_credential(saved["token"]), int(saved["project_id"]))
    except Exception:  # noqa: BLE001 - a token saved under another key cannot be read
        logger.error("The saved Vikunja API token cannot be decrypted; save it again in Settings")
        return None


class TicketScheduler:
    """Copies what changed in Vikunja every few minutes while tickets are enabled."""

    def __init__(self):
        self._task: asyncio.Task | None = None
        self._lock = asyncio.Lock()
        self.last_sync: datetime | None = None
        self.last_error: str | None = None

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
        await asyncio.sleep(50)
        while True:
            try:
                await self.sync_now()
            except asyncio.CancelledError:
                raise
            except VikunjaError:
                pass                      # recorded in last_error by sync_now
            except Exception:  # noqa: BLE001 - the loop must survive anything
                logger.exception("Ticket sync loop error")
            await asyncio.sleep(SYNC_MINUTES * 60)

    async def sync_now(self, everything: bool = False) -> dict | None:
        """One sync. None when tickets are off; raises VikunjaError when Vikunja could not be read."""
        from app.database import async_session_maker
        async with self._lock:
            async with async_session_maker() as session:
                client = await vikunja_client(session)
                if client is None:
                    return None
                started = datetime.now(timezone.utc)
                since = None if everything or self.last_sync is None else self.last_sync - OVERLAP
                try:
                    result = await store_tasks(session, await client.list_tasks(since))
                    await session.commit()
                except VikunjaError as error:
                    self.last_error = str(error)
                    logger.warning("Ticket sync failed: %s", error)
                    raise
                self.last_sync, self.last_error = started, None
                if result["created"] or result["updated"]:
                    logger.info("Ticket sync: %s", result)
                return result


ticket_scheduler = TicketScheduler()
