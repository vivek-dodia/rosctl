"""Monthly data usage for out-of-band (LTE) devices.

RouterOS interface counters count from boot, so "used this month" cannot be read from the
device. Every ``oob_usage_interval`` minutes (default 30) the collector reads ``/interface``
on each online direct-mode device whose role is ``oob``, and for its LTE and WireGuard
interfaces adds the growth since the previous sample to that day's ``interface_usage_days``
row. A counter that went backwards means the router rebooted (or the interface was
re-created); the new value is then counted in full.

The first sample of an interface only sets the baseline: traffic from before rosctl started
watching belongs to no known day and is not counted.

The reads themselves travel over the metered link. One login and one print is a few
kilobytes, so the default interval costs well under 10 MB a month per device; raise
``oob_usage_interval`` if that matters.
"""
import asyncio
import calendar
import logging
from datetime import date, datetime, timedelta, timezone

import routeros_api
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.netbox_scheduler import get_setting_value
from app.core.security import decrypt_credential
from app.database import async_session_maker
from app.models import Device
from app.models.interface_usage import InterfaceUsageDay

logger = logging.getLogger(__name__)

OOB_ROLE = "oob"
DEFAULT_INTERVAL_MINUTES = 30
MIN_INTERVAL_MINUTES = 5
RETENTION_DAYS = 400  # a full year of months plus slack
MAX_CONCURRENT_DEVICES = 4
READ_TIMEOUT = 30.0  # LTE links are slow to answer

# RouterOS /interface "type" values → the kind stored with the usage rows
METERED_TYPES = {"lte": "lte", "wg": "wireguard", "wireguard": "wireguard"}


def counter_delta(previous: int | None, current: int) -> int:
    """Bytes to add for a counter that read `previous` last time and `current` now.

    None = no earlier sample (baseline only, nothing counted). A smaller value than last time
    means the counter restarted from zero, so everything it shows is new.
    """
    if previous is None:
        return 0
    if current >= previous:
        return current - previous
    return current


def metered_interfaces(rows: list[dict]) -> list[dict]:
    """LTE and WireGuard rows of an /interface print as {name, kind, rx, tx, running, disabled}."""
    found = []
    for row in rows:
        kind = METERED_TYPES.get(str(row.get("type", "")).lower())
        name = row.get("name")
        if not kind or not name:
            continue
        found.append({
            "name": str(name)[:64], "kind": kind,
            "rx": _counter(row.get("rx-byte")), "tx": _counter(row.get("tx-byte")),
            "running": str(row.get("running", "")).lower() == "true",
            "disabled": str(row.get("disabled", "")).lower() == "true",
        })
    return found


def _counter(value) -> int:
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return 0


def month_start(day: date) -> date:
    return day.replace(day=1)


def project_month_total(used_bytes: int, now: datetime, since: datetime | None = None) -> int | None:
    """Straight-line estimate of the month's total from the usage so far.

    The rate is taken over the time actually observed: from the start of the month, or from
    `since` when collection began part-way through it. None until six hours have been
    observed, because an estimate from less than that swings wildly.
    """
    start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    observed_from = max(start, since) if since else start
    observed = (now - observed_from).total_seconds()
    if observed < 6 * 3600:
        return None
    days_in_month = calendar.monthrange(now.year, now.month)[1]
    month_end = start + timedelta(days=days_in_month)
    remaining = max(0.0, (month_end - now).total_seconds())
    return int(used_bytes + used_bytes / observed * remaining)


def _read_interfaces_sync(device: Device, password: str) -> list[dict]:
    """Worker thread: one API connection, one print."""
    connection = routeros_api.RouterOsApiPool(
        host=device.host, port=device.api_port, username=device.api_user, password=password,
        use_ssl=device.api_ssl, ssl_verify=device.api_ssl_verify, plaintext_login=True,
    )
    try:
        return metered_interfaces(connection.get_api().get_resource("/interface").get())
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


async def latest_counters(session, device_ids: list[int]) -> dict[tuple[int, str], tuple[int, int]]:
    """{(device_id, interface): (last_rx, last_tx)} from the newest row of each interface."""
    if not device_ids:
        return {}
    newest = (
        select(
            InterfaceUsageDay.device_id, InterfaceUsageDay.interface,
            func.max(InterfaceUsageDay.day).label("day"),
        )
        .where(InterfaceUsageDay.device_id.in_(device_ids))
        .group_by(InterfaceUsageDay.device_id, InterfaceUsageDay.interface)
        .subquery()
    )
    rows = await session.execute(
        select(InterfaceUsageDay.device_id, InterfaceUsageDay.interface, InterfaceUsageDay.last_rx, InterfaceUsageDay.last_tx)
        .join(newest, (InterfaceUsageDay.device_id == newest.c.device_id)
              & (InterfaceUsageDay.interface == newest.c.interface)
              & (InterfaceUsageDay.day == newest.c.day))
    )
    return {(d, i): (rx, tx) for d, i, rx, tx in rows}


async def record_sample(session, device_id: int, interfaces: list[dict], baselines: dict, now: datetime) -> int:
    """Add the growth of each interface's counters to today's row. Returns bytes added."""
    added = 0
    for iface in interfaces:
        previous = baselines.get((device_id, iface["name"]))
        rx = counter_delta(previous[0] if previous else None, iface["rx"])
        tx = counter_delta(previous[1] if previous else None, iface["tx"])
        added += rx + tx
        statement = pg_insert(InterfaceUsageDay).values(
            device_id=device_id, interface=iface["name"], kind=iface["kind"], day=now.date(),
            rx_bytes=rx, tx_bytes=tx, last_rx=iface["rx"], last_tx=iface["tx"], updated_at=now,
        )
        await session.execute(statement.on_conflict_do_update(
            index_elements=["device_id", "interface", "day"],
            set_={
                "rx_bytes": InterfaceUsageDay.rx_bytes + statement.excluded.rx_bytes,
                "tx_bytes": InterfaceUsageDay.tx_bytes + statement.excluded.tx_bytes,
                "last_rx": statement.excluded.last_rx, "last_tx": statement.excluded.last_tx,
                "kind": statement.excluded.kind, "updated_at": now,
            },
        ))
    return added


class OobUsageScheduler:
    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._lock = asyncio.Lock()

    async def start(self):
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("OOB usage collector started")

    async def stop(self):
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("OOB usage collector stopped")

    async def _run_loop(self):
        await asyncio.sleep(120)  # after the other collectors' first runs
        while self._running:
            try:
                async with async_session_maker() as session:
                    enabled = await get_setting_value(session, "oob_usage_enabled", "true") == "true"
                    try:
                        interval = max(MIN_INTERVAL_MINUTES, int(await get_setting_value(
                            session, "oob_usage_interval", str(DEFAULT_INTERVAL_MINUTES))))
                    except ValueError:
                        interval = DEFAULT_INTERVAL_MINUTES
                if enabled:
                    await self.collect_now()
                await asyncio.sleep(interval * 60)
            except asyncio.CancelledError:
                break
            except Exception as e:  # noqa: BLE001
                logger.exception(f"OOB usage collector error: {e}")
                await asyncio.sleep(60)

    async def collect_now(self) -> dict:
        async with self._lock:
            return await self._collect()

    async def _collect(self) -> dict:
        result = {"devices": 0, "failed": 0, "bytes_added": 0}
        now = datetime.now(timezone.utc)
        async with async_session_maker() as session:
            devices = list((await session.execute(
                select(Device).where(
                    Device.role == OOB_ROLE,
                    Device.connection_mode == "direct",
                    Device.status == "online",
                    Device.host.isnot(None),
                    Device.api_user.isnot(None),
                    Device.api_password.isnot(None),
                )
            )).scalars().all())
            if not devices:
                return result

            semaphore = asyncio.Semaphore(MAX_CONCURRENT_DEVICES)

            async def read(device: Device):
                async with semaphore:
                    try:
                        password = decrypt_credential(device.api_password)
                        return device, await asyncio.wait_for(
                            asyncio.to_thread(_read_interfaces_sync, device, password), READ_TIMEOUT)
                    except Exception as e:  # noqa: BLE001 - health is the health scheduler's job
                        logger.debug(f"OOB usage: {device.name or device.host} unreadable: {type(e).__name__}: {e}")
                        return device, None

            readings = await asyncio.gather(*(read(d) for d in devices))
            baselines = await latest_counters(session, [d.id for d in devices])
            for device, interfaces in readings:
                if interfaces is None:
                    result["failed"] += 1
                    continue
                result["devices"] += 1
                result["bytes_added"] += await record_sample(session, device.id, interfaces, baselines, now)

            await session.execute(
                delete(InterfaceUsageDay).where(InterfaceUsageDay.day < now.date() - timedelta(days=RETENTION_DAYS))
            )
            await session.commit()

        if result["failed"]:
            logger.info(f"OOB usage collector: {result['devices']} device(s) read, {result['failed']} unreachable")
        return result


oob_usage_scheduler = OobUsageScheduler()
