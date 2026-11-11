"""
Per-device WiFi summary.

Gathers everything the WiFi section needs in a single RouterOS API connection:
interfaces, radios, live radio state (``monitor``), registered clients and the
uplink DHCP client. Supports both the RouterOS 7 ``wifi`` package (wifi-qcom,
used by hAP ax / cAP ax) and the legacy ``wireless`` driver.

``monitor`` is not a ``/print``, so it cannot go through the generic
``/devices/{id}/command`` endpoint — that is the main reason this exists.
"""
import asyncio
import logging
from datetime import datetime, timedelta, timezone

import routeros_api
from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy import Integer, func, select

from app.api.deps import DB, CurrentUser
from app.api.devices import display_role_filter, execute_agent_fetch, get_api_connection, sanitize_error_message
from app.api.kea import HISTORY_RANGES, HistoryRange
from app.core.kea_client import normalize_mac
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.system_logger import system_logger
from app.models import Device
from app.models.kea_lease import KeaLeaseRecord, WifiApSample
from app.schemas.wifi import (
    BusiestAp,
    WifiFleetStats,
    WifiClient,
    WifiHistoryPoint,
    WifiHistoryResponse,
    WifiInterface,
    WifiRadio,
    WifiSecurity,
    WifiSummary,
    WifiUplink,
)

logger = logging.getLogger(__name__)

router = APIRouter()


# ---------------------------------------------------------------------------
# Value helpers
# ---------------------------------------------------------------------------

def _bool(value) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    return str(value).lower() in ("true", "yes", "1")


def _int(value) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(str(value).split(".")[0])
    except (TypeError, ValueError):
        return None


def _list(value) -> list[str]:
    if not value:
        return []
    return [v.strip() for v in str(value).split(",") if v.strip()]


def _first(rows: list[dict]) -> dict:
    return rows[0] if rows else {}


def _safe_get(api, path: str) -> list[dict]:
    """Fetch a table, returning [] instead of raising for missing menus."""
    try:
        return api.get_resource(path).get()
    except Exception as e:  # noqa: BLE001 - menu may not exist on this RouterOS build
        logger.debug(f"wifi summary: {path} unavailable: {e}")
        return []


def _monitor(api, path: str, name: str) -> dict:
    """Run ``<path>/monitor numbers=<name> once`` and return the single result row."""
    try:
        rows = api.get_resource(path).call("monitor", {"numbers": name, "once": ""})
        return _first(list(rows))
    except Exception as e:  # noqa: BLE001
        logger.debug(f"wifi summary: monitor {name} failed: {e}")
        return {}


# ---------------------------------------------------------------------------
# wifi package (RouterOS 7 wifi-qcom / wifi-qcom-ac)
# ---------------------------------------------------------------------------

def _resolve(iface: dict, section: str, key: str, profiles: dict[str, dict]):
    """
    Resolve ``<section>.<key>`` for a wifi interface.

    Inline values appear as dotted keys (``configuration.ssid``). When the
    interface references a named profile instead (``configuration=myprofile``)
    the value comes from that profile row.
    """
    inline = iface.get(f"{section}.{key}")
    if inline not in (None, ""):
        return inline
    profile_name = iface.get(section)
    if profile_name:
        profile = profiles.get(section, {}).get(profile_name, {})
        return profile.get(key)
    return None


def _build_wifi_interface(iface: dict, profiles: dict[str, dict], mon: dict) -> WifiInterface:
    auth_types = _list(_resolve(iface, "security", "authentication-types", profiles))
    passphrase = _resolve(iface, "security", "passphrase", profiles)
    return WifiInterface(
        name=iface.get("name", ""),
        default_name=iface.get("default-name"),
        mac_address=iface.get("mac-address"),
        radio_mac=iface.get("radio-mac"),
        # RouterOS 7.21 returns an explicit `master` flag; older builds only expose `master-interface`
        master=not iface.get("master-interface") and _bool(iface.get("master")) is not False,
        master_interface=iface.get("master-interface"),
        disabled=_bool(iface.get("disabled")) or False,
        inactive=_bool(iface.get("inactive")),
        comment=iface.get("comment"),
        ssid=_resolve(iface, "configuration", "ssid", profiles),
        hide_ssid=_bool(_resolve(iface, "configuration", "hide-ssid", profiles)),
        mode=_resolve(iface, "configuration", "mode", profiles),
        band=_resolve(iface, "channel", "band", profiles),
        width=_resolve(iface, "channel", "width", profiles),
        frequency=_resolve(iface, "channel", "frequency", profiles),
        security=WifiSecurity(
            authentication_types=auth_types,
            passphrase_set=bool(passphrase),
            ft=_bool(_resolve(iface, "security", "ft", profiles)),
        ),
        client_isolation=_bool(_resolve(iface, "datapath", "client-isolation", profiles)),
        state=mon.get("state"),
        channel=mon.get("channel"),
        tx_power=_int(mon.get("tx-power")),
        registered_peers=_int(mon.get("registered-peers")),
        authorized_peers=_int(mon.get("authorized-peers")),
    )


def _build_wifi_client(row: dict) -> WifiClient:
    return WifiClient(
        interface=row.get("interface"),
        ssid=row.get("ssid"),
        mac_address=row.get("mac-address"),
        uptime=row.get("uptime"),
        signal=_int(row.get("signal")),
        tx_rate=row.get("tx-rate"),
        rx_rate=row.get("rx-rate"),
        band=row.get("band"),
        authorized=_bool(row.get("authorized")),
        auth_type=row.get("auth-type"),
        last_activity=row.get("last-activity"),
        bytes=row.get("bytes"),
        packets=row.get("packets"),
        comment=row.get("comment"),
    )


def _collect_wifi(api, ifaces: list[dict], with_monitor: bool) -> dict:
    profiles = {
        section: {p.get("name"): p for p in _safe_get(api, f"/interface/wifi/{section}") if p.get("name")}
        for section in ("configuration", "security", "channel", "datapath")
    }
    radios = [
        WifiRadio(
            radio_mac=r.get("radio-mac"),
            interface=r.get("interface"),
            hw_type=r.get("hw-type"),
            bands=_list(r.get("bands")),
            current_country=r.get("current-country"),
            tx_chains=r.get("tx-chains"),
            rx_chains=r.get("rx-chains"),
            max_peers=_int(r.get("max-peers")),
        )
        for r in _safe_get(api, "/interface/wifi/radio")
    ]

    interfaces: list[WifiInterface] = []
    monitor_available = False
    for iface in ifaces:
        name = iface.get("name")
        mon = {}
        if with_monitor and name and not _bool(iface.get("disabled")):
            mon = _monitor(api, "/interface/wifi", name)
            monitor_available = monitor_available or bool(mon)
        interfaces.append(_build_wifi_interface(iface, profiles, mon))

    clients = [_build_wifi_client(c) for c in _safe_get(api, "/interface/wifi/registration-table")]
    capsman = _first(_safe_get(api, "/interface/wifi/capsman"))

    return {
        "radios": radios,
        "interfaces": interfaces,
        "clients": clients,
        "capsman_enabled": _bool(capsman.get("enabled")) if capsman else None,
        "monitor_available": monitor_available,
    }


# ---------------------------------------------------------------------------
# legacy wireless driver
# ---------------------------------------------------------------------------

def _collect_wireless(api, ifaces: list[dict], with_monitor: bool) -> dict:
    sec_profiles = {
        p.get("name"): p for p in _safe_get(api, "/interface/wireless/security-profiles") if p.get("name")
    }

    interfaces: list[WifiInterface] = []
    monitor_available = False
    for iface in ifaces:
        name = iface.get("name")
        mon = {}
        if with_monitor and name and not _bool(iface.get("disabled")):
            mon = _monitor(api, "/interface/wireless", name)
            monitor_available = monitor_available or bool(mon)

        prof = sec_profiles.get(iface.get("security-profile", ""), {})
        auth_types = _list(prof.get("authentication-types"))
        passphrase_set = bool(prof.get("wpa2-pre-shared-key") or prof.get("wpa-pre-shared-key"))

        interfaces.append(
            WifiInterface(
                name=name or "",
                default_name=iface.get("default-name"),
                mac_address=iface.get("mac-address"),
                master=iface.get("master-interface") in (None, "", "none"),
                master_interface=iface.get("master-interface") if iface.get("master-interface") not in ("", "none") else None,
                disabled=_bool(iface.get("disabled")) or False,
                comment=iface.get("comment"),
                ssid=iface.get("ssid"),
                hide_ssid=_bool(iface.get("hide-ssid")),
                mode=iface.get("mode"),
                band=iface.get("band"),
                width=iface.get("channel-width"),
                frequency=iface.get("frequency"),
                security=WifiSecurity(authentication_types=auth_types, passphrase_set=passphrase_set),
                state=mon.get("status") or ("running" if _bool(iface.get("running")) else None),
                channel=mon.get("channel"),
                tx_power=_int(mon.get("current-tx-powers", "").split(",")[0].split(":")[-1]) if mon.get("current-tx-powers") else None,
                registered_peers=_int(mon.get("registered-clients")),
                authorized_peers=_int(mon.get("authenticated-clients")),
                noise_floor=_int(mon.get("noise-floor")),
            )
        )

    clients = [
        WifiClient(
            interface=c.get("interface"),
            mac_address=c.get("mac-address"),
            uptime=c.get("uptime"),
            signal=_int(c.get("signal-strength", "").split("@")[0]) if c.get("signal-strength") else None,
            tx_rate=c.get("tx-rate"),
            rx_rate=c.get("rx-rate"),
            last_activity=c.get("last-activity"),
            bytes=c.get("bytes"),
            packets=c.get("packets"),
            comment=c.get("comment"),
        )
        for c in _safe_get(api, "/interface/wireless/registration-table")
    ]

    return {
        "radios": [],
        "interfaces": interfaces,
        "clients": clients,
        "capsman_enabled": None,
        "monitor_available": monitor_available,
    }


# ---------------------------------------------------------------------------
# shared
# ---------------------------------------------------------------------------

def _build_uplink(dhcp_clients: list[dict], interfaces: list[dict]) -> WifiUplink | None:
    """Uplink = first enabled DHCP client (APs provisioned by default config get their IP this way)."""
    for dc in dhcp_clients:
        if _bool(dc.get("disabled")):
            continue
        link = next((i for i in interfaces if i.get("name") == dc.get("interface")), {})
        return WifiUplink(
            interface=dc.get("interface"),
            status=dc.get("status"),
            address=dc.get("address"),
            gateway=dc.get("gateway"),
            dhcp_server=dc.get("dhcp-server"),
            expires_after=dc.get("expires-after"),
            link_running=_bool(link.get("running")) if link else None,
        )
    return None


def _collect_direct(device: Device) -> WifiSummary:
    """Run in a worker thread: one API connection, all queries."""
    connection = get_api_connection(device)
    try:
        api = connection.get_api()

        wifi_ifaces = _safe_get(api, "/interface/wifi")
        if wifi_ifaces:
            package = "wifi"
            data = _collect_wifi(api, wifi_ifaces, with_monitor=True)
        else:
            wireless_ifaces = _safe_get(api, "/interface/wireless")
            if wireless_ifaces:
                package = "wireless"
                data = _collect_wireless(api, wireless_ifaces, with_monitor=True)
            else:
                return WifiSummary(success=True, package="none", fetched_at=datetime.now(timezone.utc))

        uplink = _build_uplink(_safe_get(api, "/ip/dhcp-client"), _safe_get(api, "/interface"))
        return WifiSummary(
            success=True,
            package=package,
            uplink=uplink,
            fetched_at=datetime.now(timezone.utc),
            **data,
        )
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


class _AgentApi:
    """Minimal adapter so the collectors can run over agent fetches (prints only, no monitor)."""

    def __init__(self, tables: dict[str, list[dict]]):
        self._tables = tables

    def get_resource(self, path: str):
        tables = self._tables

        class _Res:
            @staticmethod
            def get():
                rows = tables.get(path)
                if rows is None:
                    raise KeyError(path)
                return rows

            @staticmethod
            def call(*_args, **_kwargs):
                raise RuntimeError("monitor not available via agent")

        return _Res()


async def _collect_agent(device: Device, db) -> WifiSummary:
    async def fetch(path: str) -> list[dict]:
        res = await execute_agent_fetch(device, path, db)
        if not res.success or not res.data:
            return []
        # Agent fetch normalizes keys to snake_case; collectors expect RouterOS kebab-case.
        return [{k.replace("_", "-"): v for k, v in row.items()} for row in res.data]

    wifi_ifaces = await fetch("/interface/wifi")
    if wifi_ifaces:
        package = "wifi"
        paths = [
            "/interface/wifi/radio", "/interface/wifi/registration-table", "/interface/wifi/capsman",
            "/interface/wifi/configuration", "/interface/wifi/security", "/interface/wifi/channel",
            "/interface/wifi/datapath",
        ]
    else:
        wireless_ifaces = await fetch("/interface/wireless")
        if not wireless_ifaces:
            return WifiSummary(success=True, package="none", fetched_at=datetime.now(timezone.utc))
        package = "wireless"
        paths = ["/interface/wireless/security-profiles", "/interface/wireless/registration-table"]

    # Sequential on purpose: execute_agent_fetch commits on the shared AsyncSession,
    # which is not safe to use from concurrent awaits (same as romon.py and /traffic).
    tables: dict[str, list[dict]] = {}
    for p in paths + ["/ip/dhcp-client", "/interface"]:
        tables[p] = await fetch(p)
    api = _AgentApi(tables)

    if package == "wifi":
        data = _collect_wifi(api, wifi_ifaces, with_monitor=False)
    else:
        data = _collect_wireless(api, wireless_ifaces, with_monitor=False)

    return WifiSummary(
        success=True,
        package=package,
        uplink=_build_uplink(tables["/ip/dhcp-client"], tables["/interface"]),
        fetched_at=datetime.now(timezone.utc),
        **data,
    )


async def _enrich_clients_from_leases(db, summary: WifiSummary) -> None:
    """
    Fill each client's IP, hostname, vendor and relay port from its Kea lease. Community-WiFi
    APs do not run DHCP themselves, so the AP's own lease table is empty and Kea is the only
    place a client MAC turns into a name.
    """
    by_mac: dict[str, list[WifiClient]] = {}
    for client in summary.clients:
        mac = normalize_mac(client.mac_address)
        if mac:
            by_mac.setdefault(mac, []).append(client)
    if not by_mac:
        return
    rows = (await db.execute(
        select(KeaLeaseRecord, Device.name, Device.identity, Device.host)
        .outerjoin(Device, Device.id == KeaLeaseRecord.device_id)
        .where(KeaLeaseRecord.mac.in_(list(by_mac)), KeaLeaseRecord.active.is_(True))
        .order_by(KeaLeaseRecord.last_seen.desc())
    )).all()
    seen: set[str] = set()
    for lease, dev_name, dev_identity, dev_host in rows:
        if lease.mac in seen:
            continue  # freshest lease per MAC wins
        seen.add(lease.mac)
        for client in by_mac[lease.mac]:
            client.ip_address = lease.ip_address
            client.hostname = lease.hostname
            client.vendor = lease.vendor
            client.vendor_class = lease.vendor_class
            client.circuit_id = lease.circuit_id
            client.lease_id = lease.id
            client.lease_device_id = lease.device_id
            client.lease_device_name = (dev_name or dev_identity or dev_host) if lease.device_id else None


# A sample older than this no longer says who is connected "now" (the collector runs every 5 minutes)
LIVE_SAMPLE_MAX_AGE = timedelta(minutes=20)


def pick_busiest(rows: list[tuple]) -> BusiestAp | None:
    """The AP with the highest peak from (device_id, name, clients, sampled_at) rows.

    Rows are every sample that equals its AP's own peak; ties between APs go to the most
    recent peak, and an AP that never had a client is not "busiest".
    """
    best = None
    for device_id, name, clients, sampled_at in rows:
        if not clients:
            continue
        if best is None or (clients, sampled_at) > (best[2], best[3]):
            best = (device_id, name, clients, sampled_at)
    if best is None:
        return None
    return BusiestAp(device_id=best[0], name=best[1] or f"Device {best[0]}", peak_clients=int(best[2]), peak_at=best[3])


@router.get("/wifi/fleet-stats", response_model=WifiFleetStats)
async def get_wifi_fleet_stats(
    db: DB, current_user: CurrentUser,
    role: str | None = Query(None, max_length=100, description="Dashboard role filter (display role); omitted = every access point"),
):
    """
    How many people the access points served: connected now, distinct client devices over the
    last 24 hours and 7 days, and the busiest AP in each window.

    "Distinct" counts client MAC addresses with an active Kea lease that the WiFi collector saw
    on an AP in the window. Phones that randomise their MAC per network still count once per
    network; a device that re-randomises is counted again.
    """
    now = datetime.now(timezone.utc)
    ap_query = select(Device.id).where(Device.role == "ap")
    scope = role.strip() if role else ""
    if scope and scope.lower() != "all":
        ap_query = ap_query.where(display_role_filter(scope))
    ap_ids = list((await db.execute(ap_query)).scalars().all())
    if not ap_ids:
        return WifiFleetStats(ap_count=0, aps_reporting=0, connected_now=0, unique_24h=0, unique_7d=0)

    # Connected now: each AP's newest recent sample
    newest = (
        select(WifiApSample.device_id, func.max(WifiApSample.sampled_at).label("at"))
        .where(WifiApSample.device_id.in_(ap_ids), WifiApSample.sampled_at >= now - LIVE_SAMPLE_MAX_AGE)
        .group_by(WifiApSample.device_id)
        .subquery()
    )
    reporting, connected = (await db.execute(
        select(func.count(), func.coalesce(func.sum(WifiApSample.clients), 0))
        .join(newest, (WifiApSample.device_id == newest.c.device_id) & (WifiApSample.sampled_at == newest.c.at))
    )).one()

    async def unique_since(since: datetime) -> int:
        return (await db.execute(
            select(func.count(func.distinct(KeaLeaseRecord.mac)))
            .where(KeaLeaseRecord.ap_device_id.in_(ap_ids), KeaLeaseRecord.ap_seen_at >= since)
        )).scalar() or 0

    async def busiest_since(since: datetime) -> BusiestAp | None:
        peaks = (
            select(WifiApSample.device_id, func.max(WifiApSample.clients).label("peak"))
            .where(WifiApSample.device_id.in_(ap_ids), WifiApSample.sampled_at >= since)
            .group_by(WifiApSample.device_id)
            .subquery()
        )
        rows = (await db.execute(
            select(WifiApSample.device_id, func.coalesce(Device.identity, Device.name, Device.host),
                   WifiApSample.clients, func.max(WifiApSample.sampled_at))
            .join(peaks, (WifiApSample.device_id == peaks.c.device_id) & (WifiApSample.clients == peaks.c.peak))
            .join(Device, Device.id == WifiApSample.device_id)
            .where(WifiApSample.sampled_at >= since)
            .group_by(WifiApSample.device_id, Device.identity, Device.name, Device.host, WifiApSample.clients)
        )).all()
        return pick_busiest(rows)

    collecting_since = (await db.execute(
        select(func.min(WifiApSample.sampled_at)).where(WifiApSample.device_id.in_(ap_ids))
    )).scalar_one_or_none()
    day, week = now - timedelta(hours=24), now - timedelta(days=7)
    return WifiFleetStats(
        ap_count=len(ap_ids), aps_reporting=int(reporting or 0), connected_now=int(connected or 0),
        unique_24h=await unique_since(day), unique_7d=await unique_since(week),
        busiest_24h=await busiest_since(day), busiest_7d=await busiest_since(week),
        collecting_since=collecting_since,
    )


@router.get("/devices/{device_id}/wifi/history", response_model=WifiHistoryResponse)
async def get_wifi_history(
    device_id: int, db: DB, current_user: CurrentUser, range: HistoryRange = Query("24h"),
):
    """Connected clients over time for an access point, from the WiFi collector's samples."""
    if (await db.execute(select(Device.id).where(Device.id == device_id))).scalar_one_or_none() is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    window, step = HISTORY_RANGES[range]
    now = datetime.now(timezone.utc)
    since = now - timedelta(seconds=window)
    first = (await db.execute(
        select(func.min(WifiApSample.sampled_at)).where(WifiApSample.device_id == device_id)
    )).scalar_one_or_none()
    bucket = func.to_timestamp(func.floor(func.extract("epoch", WifiApSample.sampled_at) / step) * step).label("bucket")
    rows = (await db.execute(
        select(
            bucket,
            func.max(WifiApSample.clients).cast(Integer),
            func.max(WifiApSample.authorized).cast(Integer),
            func.max(WifiApSample.clients_2g).cast(Integer),
            func.max(WifiApSample.clients_5g).cast(Integer),
            func.max(WifiApSample.clients_6g).cast(Integer),
            func.round(func.avg(WifiApSample.signal_avg)).cast(Integer),
            func.max(WifiApSample.clients_weak).cast(Integer),
        )
        .where(WifiApSample.device_id == device_id, WifiApSample.sampled_at >= since)
        .group_by(bucket)
        .order_by(bucket)
    )).all()
    return WifiHistoryResponse(
        range=range, bucket_seconds=step, since=since, first_sample_at=first,
        points=[
            WifiHistoryPoint(
                t=t, clients=int(c or 0), authorized=int(a or 0), clients_2g=g2, clients_5g=g5, clients_6g=g6,
                signal_avg=sig, clients_weak=weak,
            )
            for t, c, a, g2, g5, g6, sig, weak in rows
        ],
    )


@router.get("/devices/{device_id}/wifi", response_model=WifiSummary)
@limiter.limit(RATE_LIMITS["device_command"])  # same budget as /command — this replaces several of them
async def get_wifi_summary(request: Request, device_id: int, db: DB, current_user: CurrentUser):
    """
    WiFi summary for a device: radios, SSIDs with live state, clients and uplink.

    Passphrases are never returned; only whether one is configured.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    try:
        if device.connection_mode == "agent":
            summary = await _collect_agent(device, db)
        else:
            summary = await asyncio.to_thread(_collect_direct, device)
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            await db.commit()
        await _enrich_clients_from_leases(db, summary)
        return summary
    except (routeros_api.exceptions.RouterOsApiConnectionError,
            routeros_api.exceptions.RouterOsApiCommunicationError,
            ConnectionError, TimeoutError, OSError) as e:
        error_msg = sanitize_error_message(str(e))
        await system_logger.error(
            category="command",
            message="WiFi summary failed - connection error",
            details={"error": error_msg},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return WifiSummary(success=False, error=f"Connection error: {error_msg}")
    except Exception as e:  # noqa: BLE001
        logger.warning(f"WiFi summary failed for device {device_id}: {type(e).__name__}: {e}")
        await system_logger.error(
            category="command",
            message=f"WiFi summary failed - {type(e).__name__}",
            details={"error": str(e)},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
            exc_info=True,
        )
        return WifiSummary(success=False, error=f"Error: {sanitize_error_message(str(e))}")
