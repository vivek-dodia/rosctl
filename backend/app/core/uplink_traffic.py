"""Uplink throughput history for switches and routers.

Every ``uplink_traffic_interval`` minutes (default 5) the collector reads the byte counters of
each online direct-mode switch's and router's uplink interface and stores the average rate
since its previous reading in ``uplink_traffic_samples``.

Which interface is the uplink is worked out on every reading, so a failover to a backup path
is followed:

* switch: the spanning-tree root port. A switch that is the root bridge has none, so the port
  its default gateway's MAC address was learned on is used instead.
* router: the interface of the active default route. When that is a bridge, the bridge's root
  port, else the port the gateway was learned on, else the bridge itself.

A reading has no rate when there is nothing valid to compare it with: the first one, one after
a reboot (counters went backwards), one on a different interface than last time, or one more
than an hour after the previous.

Reads only: three prints, and two filtered ones when the gateway has to be looked up.

The same connection also reads the device's PoE-out ports into ``poe_samples`` (``core/poe.py``).
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

import routeros_api
from sqlalchemy import delete, func, select

from app.core.netbox_scheduler import get_setting_value
from app.core.poe import read_poe
from app.core.security import decrypt_credential
from app.database import async_session_maker
from app.models import Device
from app.models.poe_sample import PoeSample
from app.models.uplink_traffic import UplinkTrafficSample

logger = logging.getLogger(__name__)

ROLES = ("switch", "router")
DEFAULT_INTERVAL_MINUTES = 5
MIN_INTERVAL_MINUTES = 1
RETENTION_DAYS = 31
MAX_GAP_SECONDS = 3600
MAX_CONCURRENT_DEVICES = 8
READ_TIMEOUT = 30.0  # the uplink prints plus the PoE monitor
PORT_TYPES = {"ether", "bonding"}


def _flag(value) -> bool:
    return str(value).lower() == "true"


def _counter(value) -> int:
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return 0


def pick_default_route(routes: list[dict]) -> dict | None:
    """The IPv4 default route in use: the active one, else the enabled one with the lowest distance."""
    candidates = [r for r in routes if r.get("dst-address") == "0.0.0.0/0" and not _flag(r.get("disabled"))]
    if not candidates:
        return None
    return min(candidates, key=lambda r: (not _flag(r.get("active")), _counter(r.get("distance")) or 255))


def route_interface(route: dict | None) -> str | None:
    """Egress interface of a route: the part after % in immediate-gw."""
    if not route:
        return None
    immediate = str(route.get("immediate-gw") or "")
    if "%" in immediate:
        return immediate.split("%")[-1]
    return route.get("vrf-interface") or None


def route_gateway(route: dict | None) -> str | None:
    """Next-hop IP address of a route, without the %interface suffix. None for interface routes."""
    if not route:
        return None
    gateway = str(route.get("immediate-gw") or route.get("gateway") or "").split("%")[0]
    return gateway if gateway.count(".") == 3 else None


def root_port(bridge_ports: list[dict], bridge: str | None = None) -> str | None:
    """The spanning-tree root port of `bridge` (of any bridge when None)."""
    for port in bridge_ports:
        if port.get("role") == "root-port" and port.get("interface") and not _flag(port.get("disabled")):
            if bridge is None or port.get("bridge") == bridge:
                return port["interface"]
    return None


def stp_uplink(role: str, types: dict[str, str], route_iface: str | None, bridge_ports: list[dict]) -> str | None:
    """The uplink as spanning tree sees it, or None when it does not say."""
    if role == "switch":
        return root_port(bridge_ports)
    if types.get(route_iface) == "bridge":
        return root_port(bridge_ports, route_iface)
    return None


def needs_gateway_lookup(role: str, types: dict[str, str], route_iface: str | None) -> bool:
    """Whether the gateway's switch port has to be looked up when spanning tree names no uplink."""
    kind = types.get(route_iface)
    return kind == "bridge" or (role == "switch" and kind == "vlan")


def fallback_uplink(role: str, types: dict[str, str], route_iface: str | None, gateway_port: str | None) -> str | None:
    """The uplink when spanning tree names none."""
    if gateway_port and gateway_port in types:
        return gateway_port
    if role == "switch":
        # A VLAN or bridge interface only carries the switch's own management traffic
        return route_iface if types.get(route_iface) in PORT_TYPES else None
    return route_iface if route_iface in types else None


def gateway_port_from_hosts(hosts: list[dict]) -> str | None:
    """The port a MAC address was learned on, from its /interface/bridge/host rows."""
    for row in hosts:
        if _flag(row.get("local")):
            continue
        port = row.get("on-interface") or row.get("interface")
        if port:
            return port
    return None


def compute_rates(
    previous: tuple[str, int, int, datetime] | None, interface: str, rx: int, tx: int, now: datetime,
) -> tuple[int | None, int | None, int | None]:
    """(rx_bps, tx_bps, seconds) since `previous` = (interface, rx, tx, sampled_at), or Nones when not comparable."""
    if previous is None:
        return None, None, None
    prev_interface, prev_rx, prev_tx, prev_at = previous
    seconds = int((now - prev_at).total_seconds())
    if prev_interface != interface or seconds <= 0 or seconds > MAX_GAP_SECONDS or rx < prev_rx or tx < prev_tx:
        return None, None, None
    return (rx - prev_rx) * 8 // seconds, (tx - prev_tx) * 8 // seconds, seconds


def _read_device_sync(device: Device, password: str) -> dict:
    """Worker thread: {"uplink": {interface, rx, tx} | None, "poe": summarize_poe() | None}."""
    connection = routeros_api.RouterOsApiPool(
        host=device.host, port=device.api_port, username=device.api_user, password=password,
        use_ssl=device.api_ssl, ssl_verify=device.api_ssl_verify, plaintext_login=True,
    )
    try:
        api = connection.get_api()

        def query(path: str, **where) -> list[dict]:
            try:
                return api.get_resource(path).call("print", {}, where)
            except Exception as e:  # noqa: BLE001 - menu absent, or nothing matched
                logger.debug(f"uplink traffic: {path} unavailable: {e}")
                return []

        # The call that must work: a failure here means the device is unreachable
        interfaces = api.get_resource("/interface").get()
        return {"uplink": _find_uplink(device, interfaces, query), "poe": read_poe(api)}
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


def _find_uplink(device: Device, interfaces: list[dict], query) -> dict | None:
    """{interface, rx, tx} of the device's uplink, or None when it has none."""
    types = {r["name"]: r.get("type") for r in interfaces if r.get("name")}
    route = pick_default_route(query("/ip/route", **{"dst-address": "0.0.0.0/0"}))
    route_iface = route_interface(route)

    uplink = stp_uplink(device.role, types, route_iface, query("/interface/bridge/port"))
    if uplink is None:
        gateway_port = None
        gateway = route_gateway(route)
        if gateway and needs_gateway_lookup(device.role, types, route_iface):
            mac = next((r.get("mac-address") for r in query("/ip/arp", address=gateway) if r.get("mac-address")), None)
            if mac:
                gateway_port = gateway_port_from_hosts(query("/interface/bridge/host", **{"mac-address": mac}))
        uplink = fallback_uplink(device.role, types, route_iface, gateway_port)
    if uplink is None:
        return None
    row = next((r for r in interfaces if r.get("name") == uplink), None)
    if row is None:
        return None
    return {"interface": str(uplink)[:64], "rx": _counter(row.get("rx-byte")), "tx": _counter(row.get("tx-byte"))}


async def latest_samples(session, device_ids: list[int]) -> dict[int, tuple[str, int, int, datetime]]:
    """{device_id: (interface, rx_counter, tx_counter, sampled_at)} of each device's newest sample."""
    if not device_ids:
        return {}
    newest = (
        select(UplinkTrafficSample.device_id, func.max(UplinkTrafficSample.sampled_at).label("at"))
        .where(UplinkTrafficSample.device_id.in_(device_ids))
        .group_by(UplinkTrafficSample.device_id)
        .subquery()
    )
    rows = await session.execute(
        select(
            UplinkTrafficSample.device_id, UplinkTrafficSample.interface, UplinkTrafficSample.rx_counter,
            UplinkTrafficSample.tx_counter, UplinkTrafficSample.sampled_at,
        ).join(newest, (UplinkTrafficSample.device_id == newest.c.device_id)
               & (UplinkTrafficSample.sampled_at == newest.c.at))
    )
    return {d: (iface, rx, tx, at) for d, iface, rx, tx, at in rows}


class UplinkTrafficScheduler:
    def __init__(self):
        self._task: asyncio.Task | None = None
        self._running = False
        self._lock = asyncio.Lock()

    async def start(self):
        if self._running:
            return
        self._running = True
        self._task = asyncio.create_task(self._run_loop())
        logger.info("Uplink traffic collector started")

    async def stop(self):
        self._running = False
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        logger.info("Uplink traffic collector stopped")

    async def _run_loop(self):
        await asyncio.sleep(90)  # after the health scheduler's first pass has set device status
        while self._running:
            try:
                async with async_session_maker() as session:
                    enabled = await get_setting_value(session, "uplink_traffic_enabled", "true") == "true"
                    try:
                        interval = max(MIN_INTERVAL_MINUTES, int(await get_setting_value(
                            session, "uplink_traffic_interval", str(DEFAULT_INTERVAL_MINUTES))))
                    except ValueError:
                        interval = DEFAULT_INTERVAL_MINUTES
                started = asyncio.get_running_loop().time()
                if enabled:
                    await self.collect_now()
                # Keep the cadence steady whatever a pass took
                elapsed = asyncio.get_running_loop().time() - started
                await asyncio.sleep(max(30.0, interval * 60 - elapsed))
            except asyncio.CancelledError:
                break
            except Exception as e:  # noqa: BLE001
                logger.exception(f"Uplink traffic collector error: {e}")
                await asyncio.sleep(60)

    async def collect_now(self) -> dict:
        async with self._lock:
            return await self._collect()

    async def _collect(self) -> dict:
        result = {"devices": 0, "failed": 0, "no_uplink": 0, "poe": 0}
        async with async_session_maker() as session:
            devices = list((await session.execute(
                select(Device).where(
                    Device.role.in_(ROLES),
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
                        reading = await asyncio.wait_for(
                            asyncio.to_thread(_read_device_sync, device, password), READ_TIMEOUT)
                        return device, reading, datetime.now(timezone.utc), True
                    except Exception as e:  # noqa: BLE001 - reachability is the health scheduler's job
                        logger.debug(f"Uplink traffic: {device.name or device.host} unreadable: {type(e).__name__}: {e}")
                        return device, None, None, False

            readings = await asyncio.gather(*(read(d) for d in devices))
            baselines = await latest_samples(session, [d.id for d in devices])
            for device, reading, at, ok in readings:
                if not ok:
                    result["failed"] += 1
                    continue
                poe, reading = reading["poe"], reading["uplink"]
                if poe is not None:
                    result["poe"] += 1
                    session.add(PoeSample(
                        device_id=device.id, sampled_at=at, watts=poe["watts"], ports=poe["ports"],
                        ports_powered=poe["ports_powered"], ports_fault=poe["ports_fault"],
                    ))
                if reading is None:
                    result["no_uplink"] += 1
                    continue
                result["devices"] += 1
                rx_bps, tx_bps, seconds = compute_rates(
                    baselines.get(device.id), reading["interface"], reading["rx"], reading["tx"], at)
                session.add(UplinkTrafficSample(
                    device_id=device.id, sampled_at=at, interface=reading["interface"],
                    rx_counter=reading["rx"], tx_counter=reading["tx"],
                    rx_bps=rx_bps, tx_bps=tx_bps, seconds=seconds,
                ))

            await session.execute(delete(UplinkTrafficSample).where(
                UplinkTrafficSample.sampled_at < datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)))
            await session.execute(delete(PoeSample).where(
                PoeSample.sampled_at < datetime.now(timezone.utc) - timedelta(days=RETENTION_DAYS)))
            await session.commit()

        if result["failed"]:
            logger.info(f"Uplink traffic collector: {result['devices']} device(s) read, {result['failed']} unreachable")
        return result


uplink_traffic_scheduler = UplinkTrafficScheduler()
