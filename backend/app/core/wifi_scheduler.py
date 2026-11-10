"""WiFi client collector: which clients are on which access point, over time.

Every ``wifi_collect_interval`` minutes (default 5) it reads the registration table of every
online direct-mode device whose role is ``ap`` — one API connection and two prints per AP — and:

1. stamps the matching ``kea_leases`` rows (by client MAC) with the AP, interface, SSID, signal
   and time, so the Kea lease table can say which AP a CPE or phone is on and the AP's Simple
   view can name its clients from their leases;
2. writes one ``wifi_ap_samples`` row per AP (clients, authorized, per band) for the clients
   over-time chart;
3. refreshes ``devices.interface_macs`` so option-82 remote-ids and other MAC references can be
   mapped back to the device.

Health status is left to the health scheduler: a failed read here is logged and skipped, never
turned into "offline". Stops touching Kea rows when no AP-role device exists.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

import routeros_api
from sqlalchemy import bindparam, delete, select, update

from app.core.kea_client import normalize_mac
from app.core.netbox_scheduler import get_setting_value
from app.core.security import decrypt_credential
from app.core.system_logger import system_logger
from app.database import async_session_maker
from app.models import Device
from app.models.kea_lease import KeaLeaseRecord, WifiApSample

logger = logging.getLogger(__name__)

DEFAULT_COLLECT_INTERVAL = 5  # minutes
SAMPLE_RETENTION_DAYS = 90
MAX_CONCURRENT_APS = 4  # API connections in flight at once
AP_READ_TIMEOUT = 20.0  # seconds per AP
NULL_MAC = "00:00:00:00:00:00"
MAX_MAC_BACKFILL_PER_RUN = 10


def band_bucket(band: str | None) -> str | None:
    """'5ghz-ax' → '5g', '2ghz-n' → '2g', '6ghz-ax' → '6g'."""
    if not band:
        return None
    b = band.lower()
    if b.startswith("2"):
        return "2g"
    if b.startswith("5"):
        return "5g"
    if b.startswith("6"):
        return "6g"
    return None


def _truthy(value) -> bool:
    return str(value).lower() in ("true", "yes", "1")


def _int(value) -> int | None:
    try:
        return int(str(value).split("@")[0]) if value not in (None, "") else None
    except ValueError:
        return None


# A client below this is at the edge of the cell: low rates, retries, and it drags airtime
# for everyone else. Same threshold the AP page uses for "weak".
WEAK_SIGNAL_DBM = -75


def signal_stats(signals: list[int | None]) -> tuple[int | None, int | None]:
    """(mean signal in dBm, clients below WEAK_SIGNAL_DBM) over the clients that report a signal.

    Both are None when no client reports one, so "no data" is not stored as "all good".
    """
    known = [s for s in signals if s is not None and s < 0]
    if not known:
        return None, None
    return round(sum(known) / len(known)), sum(1 for s in known if s < WEAK_SIGNAL_DBM)


def _read_ap_sync(device: Device, password: str) -> dict:
    """Worker thread: registration table and interface MACs over one API connection."""
    connection = routeros_api.RouterOsApiPool(
        host=device.host, port=device.api_port, username=device.api_user, password=password,
        use_ssl=device.api_ssl, ssl_verify=device.api_ssl_verify, plaintext_login=True,
    )
    try:
        api = connection.get_api()

        def safe_get(path: str) -> list[dict]:
            try:
                return api.get_resource(path).get()
            except Exception:  # noqa: BLE001 - path absent on this package / version
                return []

        clients = safe_get("/interface/wifi/registration-table") or safe_get("/interface/wireless/registration-table")
        macs = sorted({
            m for m in (normalize_mac(row.get("mac-address")) for row in safe_get("/interface"))
            if m and m != NULL_MAC  # loopback / unbound bridges report all zeros
        })
        return {"clients": clients, "interface_macs": macs}
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


class WifiScheduler:
    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._lock = asyncio.Lock()

    async def start(self):
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("WiFi collector started")

    async def stop(self):
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("WiFi collector stopped")

    async def _run_loop(self):
        await asyncio.sleep(90)  # let the app settle; offset from the NetBox and Kea loops
        while self._running:
            try:
                async with async_session_maker() as session:
                    enabled = await get_setting_value(session, "wifi_collect_enabled", "true") == "true"
                    try:
                        interval = max(1, int(await get_setting_value(session, "wifi_collect_interval", str(DEFAULT_COLLECT_INTERVAL))))
                    except ValueError:
                        interval = DEFAULT_COLLECT_INTERVAL
                if enabled:
                    await self.collect_now()
                await asyncio.sleep(interval * 60)
            except asyncio.CancelledError:
                break
            except Exception as e:  # noqa: BLE001
                logger.exception(f"WiFi collector error: {e}")
                await asyncio.sleep(60)

    async def collect_now(self) -> dict:
        async with self._lock:
            return await self._collect()

    async def _backfill_interface_macs(self, session) -> int:
        """
        Learn interface MACs for online direct-mode devices that do not have them yet (adopted before
        the column existed, or never refreshed), a few per run so a large fleet is covered gradually.
        Switches need this for the option-82 relay match.
        """
        devices = list((await session.execute(
            select(Device).where(
                Device.connection_mode == "direct",
                Device.status == "online",
                Device.interface_macs.is_(None),
                Device.host.isnot(None),
                Device.api_user.isnot(None),
                Device.api_password.isnot(None),
            ).order_by(Device.id).limit(MAX_MAC_BACKFILL_PER_RUN)
        )).scalars().all())
        learned = 0
        for device in devices:
            try:
                data = await asyncio.wait_for(
                    asyncio.to_thread(_read_ap_sync, device, decrypt_credential(device.api_password)), AP_READ_TIMEOUT,
                )
            except Exception as e:  # noqa: BLE001
                logger.debug(f"WiFi collector: MAC backfill skipped for {device.name or device.host}: {e}")
                continue
            # An empty list still counts as learned, so an odd device is not retried forever
            device.interface_macs = data["interface_macs"]
            learned += 1
        return learned

    async def _collect(self) -> dict:
        result = {"aps": 0, "clients": 0, "leases_updated": 0, "failed": 0, "macs_learned": 0}
        async with async_session_maker() as session:
            result["macs_learned"] = await self._backfill_interface_macs(session)
            if result["macs_learned"]:
                await session.commit()
                logger.info(f"WiFi collector: learned interface MACs for {result['macs_learned']} device(s)")
            aps = list((await session.execute(
                select(Device).where(
                    Device.role == "ap",
                    Device.connection_mode == "direct",
                    Device.status == "online",
                    Device.host.isnot(None),
                    Device.api_user.isnot(None),
                    Device.api_password.isnot(None),
                )
            )).scalars().all())
            if not aps:
                return result  # MAC backfill above already committed

            now = datetime.now(timezone.utc)
            semaphore = asyncio.Semaphore(MAX_CONCURRENT_APS)

            async def read(ap: Device) -> tuple[Device, dict | None]:
                async with semaphore:
                    try:
                        password = decrypt_credential(ap.api_password)
                        data = await asyncio.wait_for(asyncio.to_thread(_read_ap_sync, ap, password), AP_READ_TIMEOUT)
                        return ap, data
                    except Exception as e:  # noqa: BLE001 - one unreachable AP must not stop the run
                        logger.debug(f"WiFi collector: {ap.name or ap.host}: {e}")
                        return ap, None

            # Reads run concurrently (threads); all database writes happen afterwards on this one session
            readings = await asyncio.gather(*(read(ap) for ap in aps))

            # Core-level executemany UPDATE (the ORM would treat a parameter list as "bulk update by
            # primary key"); one statement, one row set per client
            leases = KeaLeaseRecord.__table__
            stamp = (
                update(leases)
                .where(leases.c.mac == bindparam("b_mac"), leases.c.active.is_(True))
                .values(
                    ap_device_id=bindparam("b_ap"), ap_interface=bindparam("b_iface"), ap_ssid=bindparam("b_ssid"),
                    ap_signal=bindparam("b_signal"), ap_seen_at=bindparam("b_seen"),
                )
            )
            for ap, data in readings:
                if data is None:
                    result["failed"] += 1
                    continue
                result["aps"] += 1
                clients = data["clients"]
                result["clients"] += len(clients)

                if data["interface_macs"] and data["interface_macs"] != (ap.interface_macs or []):
                    ap.interface_macs = data["interface_macs"]

                per_band = {"2g": 0, "5g": 0, "6g": 0}
                authorized = 0
                params = []
                for row in clients:
                    mac = normalize_mac(row.get("mac-address"))
                    if not mac:
                        continue
                    bucket = band_bucket(row.get("band"))
                    if bucket:
                        per_band[bucket] += 1
                    if _truthy(row.get("authorized", "true")):
                        authorized += 1
                    params.append({
                        "b_mac": mac, "b_ap": ap.id,
                        "b_iface": (row.get("interface") or None) and str(row.get("interface"))[:64],
                        "b_ssid": (row.get("ssid") or None) and str(row.get("ssid"))[:64],
                        "b_signal": _int(row.get("signal")), "b_seen": now,
                    })
                if params:
                    stamped = await session.execute(stamp, params)
                    result["leases_updated"] += max(stamped.rowcount or 0, 0)  # -1 = driver gives no count for executemany

                signal_avg, clients_weak = signal_stats([_int(row.get("signal")) for row in clients])
                session.add(WifiApSample(
                    device_id=ap.id, sampled_at=now, clients=len(clients), authorized=authorized,
                    clients_2g=per_band["2g"], clients_5g=per_band["5g"], clients_6g=per_band["6g"],
                    signal_avg=signal_avg, clients_weak=clients_weak,
                ))

            await session.execute(
                delete(WifiApSample).where(WifiApSample.sampled_at < now - timedelta(days=SAMPLE_RETENTION_DAYS))
            )
            await session.commit()

        if result["failed"]:
            logger.info(f"WiFi collector: {result['aps']} AP(s) read, {result['failed']} unreachable, {result['clients']} clients")
        else:
            logger.debug(f"WiFi collector: {result['aps']} AP(s), {result['clients']} clients, {result['leases_updated']} leases stamped")
        return result


wifi_scheduler = WifiScheduler()
