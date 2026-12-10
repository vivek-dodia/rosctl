"""
Summary for out-of-band (LTE) devices.

One RouterOS API connection gathers the modem state (``/interface/lte monitor``), WireGuard
tunnels with their peers, the active default routes and whether RoMON is on. The month's data
usage comes from ``interface_usage_days`` (see ``core/oob_usage.py``) and is returned even when
the device cannot be reached, because "the LTE link is down" is exactly when this page is opened.

Keys are never returned: only the named fields below are copied out of the RouterOS rows.
"""
import asyncio
import logging
import re
from datetime import datetime, timezone

import routeros_api
from fastapi import APIRouter, HTTPException, Query, Request, status
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser
from app.api.devices import display_role_filter, get_api_connection, sanitize_error_message
from app.core.oob_usage import OOB_ROLE, counter_delta, metered_interfaces, month_start, project_month_total
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.models import Device
from app.models.interface_usage import InterfaceUsageDay
from app.schemas.oob import (
    DefaultRoute,
    InterfaceUsage,
    LteModem,
    MonthUsage,
    OobSummary,
    UsageDay,
    WireguardPeer,
    WireguardTunnel,
)

logger = logging.getLogger(__name__)

router = APIRouter()

_DURATION_PART = re.compile(r"(\d+)(ms|[wdhms])")
_DURATION_UNITS = {"w": 604800, "d": 86400, "h": 3600, "m": 60, "s": 1}


def parse_duration(text: str | None) -> int | None:
    """RouterOS duration ("1w2d3h4m5s", "45s", "00:01:23") in seconds; None when empty or unparseable."""
    if not text:
        return None
    text = str(text).strip()
    if re.fullmatch(r"\d+:\d{2}:\d{2}", text):
        hours, minutes, seconds = (int(p) for p in text.split(":"))
        return hours * 3600 + minutes * 60 + seconds
    total, position = 0, 0
    for match in _DURATION_PART.finditer(text):
        if match.start() != position:
            return None
        position = match.end()
        if match.group(2) != "ms":
            total += int(match.group(1)) * _DURATION_UNITS[match.group(2)]
    if position != len(text) or position == 0:
        return None
    return total


def _number(value) -> float | None:
    """First signed number in a RouterOS value ("-95", "-11.5", "-95dBm"); None when there is none."""
    if value is None:
        return None
    match = re.search(r"-?\d+(?:\.\d+)?", str(value))
    return float(match.group()) if match else None


def _int(value) -> int | None:
    number = _number(value)
    return None if number is None else int(round(number))


def _bool(value) -> bool:
    return str(value).lower() in ("true", "yes", "1")


def _text(value) -> str | None:
    if value is None:
        return None
    value = str(value).strip()
    return value or None


def _addresses_by_interface(rows: list[dict]) -> dict[str, str]:
    out: dict[str, str] = {}
    for row in rows:
        iface, address = row.get("interface"), row.get("address")
        if iface and address and not _bool(row.get("disabled")):
            out.setdefault(iface, address)
    return out


def build_modem(row: dict, monitor: dict, counters: dict, address: str | None, apn: str | None) -> LteModem:
    name = row.get("name", "")
    counter = counters.get(name, {})
    return LteModem(
        name=name,
        running=_bool(row.get("running")) or bool(counter.get("running")),
        disabled=_bool(row.get("disabled")),
        comment=_text(row.get("comment")),
        monitor_available=bool(monitor),
        status=_text(monitor.get("status")),
        registration_status=_text(monitor.get("registration-status")),
        operator=_text(monitor.get("current-operator")),
        access_technology=_text(monitor.get("access-technology")),
        primary_band=_text(monitor.get("primary-band")),
        ca_band=_text(monitor.get("ca-band")),
        session_uptime=_text(monitor.get("session-uptime")),
        rssi=_int(monitor.get("rssi")),
        rsrp=_int(monitor.get("rsrp")),
        rsrq=_number(monitor.get("rsrq")),
        sinr=_int(monitor.get("sinr")),
        cqi=_int(monitor.get("cqi")),
        cell_id=_text(monitor.get("current-cellid")),
        enb_id=_text(monitor.get("enb-id")),
        phy_cellid=_text(monitor.get("phy-cellid")),
        lac=_text(monitor.get("lac")),
        manufacturer=_text(monitor.get("manufacturer")),
        model=_text(monitor.get("model")),
        revision=_text(monitor.get("revision")),
        imei=_text(monitor.get("imei")),
        iccid=_text(monitor.get("uicc")),
        apn=apn,
        ip_address=address,
        rx_bytes=counter.get("rx", 0),
        tx_bytes=counter.get("tx", 0),
    )


def build_tunnels(wg_rows: list[dict], peer_rows: list[dict], counters: dict, addresses: dict[str, str]) -> list[WireguardTunnel]:
    peers_by_iface: dict[str, list[WireguardPeer]] = {}
    for row in peer_rows:
        iface = row.get("interface")
        endpoint = _text(row.get("current-endpoint-address")) or _text(row.get("endpoint-address"))
        port = _text(row.get("current-endpoint-port")) or _text(row.get("endpoint-port"))
        if endpoint and port and port != "0":
            endpoint = f"{endpoint}:{port}"
        peers_by_iface.setdefault(iface, []).append(WireguardPeer(
            name=_text(row.get("name")) or _text(row.get("comment")),
            interface=iface,
            endpoint=endpoint,
            allowed_address=_text(row.get("allowed-address")),
            disabled=_bool(row.get("disabled")),
            last_handshake=_text(row.get("last-handshake")),
            last_handshake_seconds=parse_duration(row.get("last-handshake")),
            rx_bytes=_int(row.get("rx")) or 0,
            tx_bytes=_int(row.get("tx")) or 0,
        ))
    tunnels = []
    for row in wg_rows:
        name = row.get("name", "")
        counter = counters.get(name, {})
        tunnels.append(WireguardTunnel(
            name=name,
            running=_bool(row.get("running")) or bool(counter.get("running")),
            disabled=_bool(row.get("disabled")),
            listen_port=_int(row.get("listen-port")),
            ip_address=addresses.get(name),
            rx_bytes=counter.get("rx", 0),
            tx_bytes=counter.get("tx", 0),
            peers=peers_by_iface.get(name, []),
        ))
    return tunnels


def build_default_routes(rows: list[dict], lte_names: set[str]) -> list[DefaultRoute]:
    """Active IPv4 default routes, lowest distance first."""
    routes = []
    for row in rows:
        if row.get("dst-address") != "0.0.0.0/0" or not _bool(row.get("active")) or _bool(row.get("disabled")):
            continue
        # immediate-gw is "192.0.2.1%lte1" or just "lte1"
        immediate = _text(row.get("immediate-gw")) or ""
        interface = immediate.split("%")[-1] if immediate else None
        gateway = _text(row.get("gateway"))
        if not interface and gateway in lte_names:
            interface = gateway
        routes.append(DefaultRoute(
            gateway=gateway, interface=interface, distance=_int(row.get("distance")),
            via_lte=bool(interface) and interface in lte_names,
        ))
    routes.sort(key=lambda r: (r.distance if r.distance is not None else 255))
    return routes


def _collect_sync(device: Device) -> dict:
    """Worker thread: one API connection, all queries."""
    connection = get_api_connection(device)
    try:
        api = connection.get_api()

        def safe(path: str) -> list[dict]:
            try:
                return api.get_resource(path).get()
            except Exception as e:  # noqa: BLE001 - menu absent on this package set
                logger.debug(f"oob summary: {path} unavailable: {e}")
                return []

        # The one call that must work: a failure here means the device is unreachable
        metered = metered_interfaces(api.get_resource("/interface").get())
        counters = {m["name"]: m for m in metered}

        lte_rows = safe("/interface/lte")
        monitors: dict[str, dict] = {}
        for row in lte_rows:
            name = row.get("name")
            if not name or _bool(row.get("disabled")):
                continue
            try:
                rows = api.get_resource("/interface/lte").call("monitor", {"numbers": name, "once": ""})
                monitors[name] = dict(list(rows)[0]) if rows else {}
            except Exception as e:  # noqa: BLE001 - modem busy or not initialised
                logger.debug(f"oob summary: lte monitor {name} failed: {e}")

        apns = {row.get("name"): _text(row.get("apn")) for row in safe("/interface/lte/apn")}
        addresses = _addresses_by_interface(safe("/ip/address"))
        modems = []
        for row in lte_rows:
            profile = str(row.get("apn-profiles", "")).split(",")[0].strip()
            modems.append(build_modem(
                row, monitors.get(row.get("name"), {}), counters,
                addresses.get(row.get("name")), apns.get(profile),
            ))

        romon = safe("/tool/romon")
        return {
            "metered": metered,
            "modems": modems,
            "tunnels": build_tunnels(
                safe("/interface/wireguard"), safe("/interface/wireguard/peers"), counters, addresses),
            "default_routes": build_default_routes(safe("/ip/route"), {r.get("name") for r in lte_rows}),
            "romon_enabled": _bool(romon[0].get("enabled")) if romon else None,
        }
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


def summarize_usage(rows: list, live: list[dict] | None, baselines: dict[str, tuple[int, int]],
                    collecting_since, last_sample_at, now: datetime) -> MonthUsage:
    """Month-to-date usage per interface from stored day rows, plus traffic since the last sample.

    `rows` are (interface, kind, day, rx_bytes, tx_bytes) for the current month; `live` is the
    device's current counters (None when it could not be read); `baselines` the last stored raw
    counters per interface.
    """
    per_iface: dict[str, dict] = {}
    for interface, kind, day, rx, tx in rows:
        entry = per_iface.setdefault(interface, {"kind": kind, "rx": 0, "tx": 0, "days": {}})
        entry["rx"] += rx
        entry["tx"] += tx
        entry["days"][day] = [rx, tx]

    includes_live = False
    for iface in live or []:
        previous = baselines.get(iface["name"])
        if previous is None:
            continue  # never sampled: the collector sets the baseline, nothing to add yet
        rx, tx = counter_delta(previous[0], iface["rx"]), counter_delta(previous[1], iface["tx"])
        if rx or tx:
            entry = per_iface.setdefault(iface["name"], {"kind": iface["kind"], "rx": 0, "tx": 0, "days": {}})
            entry["rx"] += rx
            entry["tx"] += tx
            today = entry["days"].setdefault(now.date(), [0, 0])
            today[0] += rx
            today[1] += tx
            includes_live = True

    interfaces = [
        InterfaceUsage(
            interface=name, kind=e["kind"], rx_bytes=e["rx"], tx_bytes=e["tx"], total_bytes=e["rx"] + e["tx"],
            days=[UsageDay(day=d, rx_bytes=v[0], tx_bytes=v[1]) for d, v in sorted(e["days"].items())],
        )
        for name, e in sorted(per_iface.items(), key=lambda kv: (kv[1]["kind"] != "lte", kv[0]))
    ]
    lte_total = sum(i.total_bytes for i in interfaces if i.kind == "lte")
    since_dt = (
        datetime(collecting_since.year, collecting_since.month, collecting_since.day, tzinfo=timezone.utc)
        if collecting_since else None
    )
    return MonthUsage(
        month=now.strftime("%Y-%m"),
        interfaces=interfaces,
        lte_total_bytes=lte_total,
        projected_lte_bytes=project_month_total(lte_total, now, since_dt) if since_dt and lte_total else None,
        collecting_since=collecting_since,
        last_sample_at=last_sample_at,
        includes_live=includes_live,
    )


async def _load_usage(db, device_id: int, live: list[dict] | None, now: datetime) -> MonthUsage:
    rows = (await db.execute(
        select(InterfaceUsageDay.interface, InterfaceUsageDay.kind, InterfaceUsageDay.day,
               InterfaceUsageDay.rx_bytes, InterfaceUsageDay.tx_bytes)
        .where(InterfaceUsageDay.device_id == device_id, InterfaceUsageDay.day >= month_start(now.date()))
    )).all()
    collecting_since, last_sample_at = (await db.execute(
        select(func.min(InterfaceUsageDay.day), func.max(InterfaceUsageDay.updated_at))
        .where(InterfaceUsageDay.device_id == device_id)
    )).one()
    from app.core.oob_usage import latest_counters
    baselines = {iface: counters for (_, iface), counters in (await latest_counters(db, [device_id])).items()}
    return summarize_usage(rows, live, baselines, collecting_since, last_sample_at, now)


@router.get("/devices/{device_id}/oob", response_model=OobSummary)
@limiter.limit(RATE_LIMITS["device_command"])
async def get_oob_summary(request: Request, device_id: int, db: DB, current_user: CurrentUser):
    """LTE modem state, WireGuard tunnels, default routes and this month's data usage."""
    device = (await db.execute(select(Device).where(Device.id == device_id))).scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    now = datetime.now(timezone.utc)
    error: str | None = None
    data: dict | None = None
    if device.connection_mode == "agent":
        error = "Live LTE state is only available for direct-mode devices"
    else:
        try:
            data = await asyncio.to_thread(_collect_sync, device)
            device.status = "online"
            device.last_seen = now
            await db.commit()
        except (routeros_api.exceptions.RouterOsApiConnectionError,
                routeros_api.exceptions.RouterOsApiCommunicationError,
                ConnectionError, TimeoutError, OSError) as e:
            error = f"Connection error: {sanitize_error_message(str(e))}"
        except Exception as e:  # noqa: BLE001
            logger.warning(f"OOB summary failed for device {device_id}: {type(e).__name__}: {e}")
            error = f"Error: {sanitize_error_message(str(e))}"

    usage = await _load_usage(db, device_id, data["metered"] if data else None, now)
    if data is None:
        return OobSummary(success=False, error=error, fetched_at=now, usage=usage)
    return OobSummary(
        success=True, fetched_at=now, modems=data["modems"], tunnels=data["tunnels"],
        default_routes=data["default_routes"], romon_enabled=data["romon_enabled"], usage=usage,
    )


class OobHeaviest(BaseModel):
    device_id: int
    name: str
    bytes: int


class OobFleetUsage(BaseModel):
    """LTE data used by the out-of-band devices in scope, for the dashboard."""
    device_count: int = 0
    reporting: int = 0                       # devices with LTE usage recorded this month
    month: str | None = None                 # "2026-12"
    month_bytes: int = 0                     # LTE, download and upload together
    projected_bytes: int | None = None       # month_bytes carried to the end of the month at this pace
    last_month_bytes: int | None = None      # None: nothing was recorded last month
    heaviest: OobHeaviest | None = None      # this month


def previous_month_start(today):
    """First day of the month before the one `today` is in."""
    first = month_start(today)
    return first.replace(year=first.year - 1, month=12) if first.month == 1 else first.replace(month=first.month - 1)


@router.get("/oob/fleet-usage", response_model=OobFleetUsage)
async def get_oob_fleet_usage(
    db: DB, current_user: CurrentUser,
    role: str | None = Query(None, max_length=100, description="Dashboard role filter (display role); omitted = every OOB device"),
):
    """LTE data the out-of-band devices in scope used this month, last month, and who used the most."""
    now = datetime.now(timezone.utc)
    query = select(Device.id, Device.identity, Device.name, Device.host).where(Device.role == OOB_ROLE)
    scope = role.strip() if role else ""
    if scope and scope.lower() != "all":
        query = query.where(display_role_filter(scope))
    devices = {d.id: d for d in (await db.execute(query)).all()}
    if not devices:
        return OobFleetUsage()

    this_month, last_month = month_start(now.date()), previous_month_start(now.date())
    usage = InterfaceUsageDay
    carried = func.coalesce(func.sum(usage.rx_bytes + usage.tx_bytes), 0)
    lte = usage.device_id.in_(devices) & (usage.kind == "lte")

    per_device = (await db.execute(
        select(usage.device_id, carried).where(lte, usage.day >= this_month).group_by(usage.device_id)
    )).all()
    month_bytes = sum(int(total) for _, total in per_device)
    top = max(per_device, key=lambda row: row[1], default=None)
    last_rows, last_bytes = (await db.execute(
        select(func.count(), carried).where(lte, usage.day >= last_month, usage.day < this_month)
    )).one()
    # The projection starts where collection did, when that was after the 1st
    first_day = (await db.execute(select(func.min(usage.day)).where(lte, usage.day >= this_month))).scalar()
    since = datetime(first_day.year, first_day.month, first_day.day, tzinfo=timezone.utc) if first_day else None

    heaviest = None
    if top is not None and top[1] > 0:
        device = devices[top[0]]
        heaviest = OobHeaviest(device_id=device.id, name=device.identity or device.name or device.host or f"device {device.id}", bytes=int(top[1]))
    return OobFleetUsage(
        device_count=len(devices),
        reporting=sum(1 for _, total in per_device if total > 0),
        month=now.strftime("%Y-%m"),
        month_bytes=month_bytes,
        projected_bytes=project_month_total(month_bytes, now, since) if since and month_bytes else None,
        last_month_bytes=int(last_bytes) if last_rows else None,
        heaviest=heaviest,
    )
