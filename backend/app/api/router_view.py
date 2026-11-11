"""
Router Simple view: is traffic leaving, over which uplink, is routing converged, and are the
services a site depends on (DHCP, NAT table, management VPN) healthy.

One RouterOS API connection, read-only: prints plus two one-shot monitors (link rate and
current throughput). The builders are pure functions over RouterOS rows; their shapes were
taken from a site gateway and a core CCR2004 with OSPF, a DHCP relay and a backup default
route. BGP is mapped from the documented RouterOS 7 fields only, as neither unit runs it.
"""
import asyncio
import logging
from datetime import datetime, timezone

import routeros_api
from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.api.devices import get_api_connection, sanitize_error_message
from app.api.oob import parse_duration
from app.api.switch import _bool, _float, _int, _text, primary_interface
from app.core.kea_client import normalize_mac
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.models import Device
from app.schemas.router import (
    BgpSession,
    DhcpRelayInfo,
    DhcpServerInfo,
    NetwatchProbe,
    OspfNeighbor,
    OspfSummary,
    RouterHealth,
    RouterInterface,
    RouterSummary,
    RouterUplink,
)

logger = logging.getLogger(__name__)

router = APIRouter()

MONITOR_CHUNK = 32
MAX_INTERFACES = 24            # busiest running interfaces listed
MAX_OSPF_LISTED = 8
RECENT_ADJACENCY_SECONDS = 3600  # an adjacency younger than this was (re)established recently
PHYSICAL_TYPES = {"ether"}
LISTED_TYPES = {"ether", "bridge", "vlan", "bonding", "lte", "wg", "pppoe-out", "l2tp-out", "sstp-out", "ovpn-out"}


def route_source(row: dict) -> str:
    for flag in ("static", "dhcp", "ospf", "bgp", "connect"):
        if _bool(row.get(flag)):
            return flag
    return "other"


def interface_of(row: dict) -> str | None:
    """Egress interface of a route: the part after % in immediate-gw, or the gateway when it is an interface."""
    immediate = _text(row.get("immediate-gw")) or ""
    if "%" in immediate:
        return immediate.split("%")[-1]
    return _text(row.get("vrf-interface")) or (immediate or None)


def build_uplinks(routes: list[dict]) -> list[RouterUplink]:
    """IPv4 default routes: the active one first, then standbys by distance. Disabled ones are left out."""
    uplinks = []
    for row in routes:
        if row.get("dst-address") != "0.0.0.0/0" or _bool(row.get("disabled")):
            continue
        uplinks.append(RouterUplink(
            gateway=_text(row.get("gateway")), interface=interface_of(row), distance=_int(row.get("distance")),
            active=_bool(row.get("active")), source=route_source(row), comment=_text(row.get("comment")),
        ))
    uplinks.sort(key=lambda u: (not u.active, u.distance if u.distance is not None else 255))
    return uplinks


def addresses_by_interface(rows: list[dict]) -> dict[str, str]:
    out: dict[str, str] = {}
    for row in rows:
        iface, address = row.get("interface"), row.get("address")
        if iface and address and not _bool(row.get("disabled")):
            out.setdefault(iface, address)
    return out


def neighbors_by_interface(rows: list[dict]) -> dict[str, tuple[str, str | None]]:
    """{interface: (identity, MAC)} for neighbours that name themselves, LLDP preferred."""
    out: dict[str, tuple[str, str | None, bool]] = {}
    for row in rows:
        iface, identity = primary_interface(row.get("interface")), _text(row.get("identity"))
        if not iface or not identity:
            continue
        lldp = "lldp" in str(row.get("discovered-by", ""))
        if iface not in out or (lldp and not out[iface][2]):
            out[iface] = (identity, normalize_mac(row.get("mac-address")), lldp)
    return {iface: (identity, mac) for iface, (identity, mac, _) in out.items()}


def build_interfaces(
    interfaces: list[dict], monitors: dict[str, dict], traffic: dict[str, dict],
    addresses: dict[str, str], neighbors: dict[str, tuple[str, str | None]],
) -> list[RouterInterface]:
    """Running interfaces worth showing, busiest first."""
    out = []
    for row in interfaces:
        name, kind = row.get("name"), row.get("type")
        if not name or kind not in LISTED_TYPES or not _bool(row.get("running")) or _bool(row.get("disabled")):
            continue
        monitor, flow = monitors.get(name, {}), traffic.get(name, {})
        neighbor = neighbors.get(name)
        out.append(RouterInterface(
            name=name, type=kind, comment=_text(row.get("comment")), running=True,
            rate=_text(monitor.get("rate")),
            rx_bps=_int(flow.get("rx-bits-per-second")), tx_bps=_int(flow.get("tx-bits-per-second")),
            link_downs=_int(row.get("link-downs")), address=addresses.get(name),
            neighbor=neighbor[0] if neighbor else None,
            sfp_part=_text(monitor.get("sfp-vendor-part-number")),
            sfp_rx_power_dbm=_float(monitor.get("sfp-rx-power")), sfp_tx_power_dbm=_float(monitor.get("sfp-tx-power")),
        ))
    out.sort(key=lambda i: (-((i.rx_bps or 0) + (i.tx_bps or 0)), i.name))
    return out[:MAX_INTERFACES]


def build_ospf(instances: list[dict], neighbors: list[dict]) -> OspfSummary | None:
    active = [i for i in instances if not _bool(i.get("disabled"))]
    if not active and not neighbors:
        return None
    parsed = [
        OspfNeighbor(
            address=_text(n.get("address")), router_id=_text(n.get("router-id")), state=_text(n.get("state")),
            adjacency=_text(n.get("adjacency")), adjacency_seconds=parse_duration(n.get("adjacency")),
            state_changes=_int(n.get("state-changes")),
        )
        for n in neighbors
    ]
    full = [n for n in parsed if (n.state or "").lower() == "full"]
    not_full = [n for n in parsed if (n.state or "").lower() != "full"]
    recent = sorted(
        (n for n in full if n.adjacency_seconds is not None and n.adjacency_seconds < RECENT_ADJACENCY_SECONDS),
        key=lambda n: n.adjacency_seconds,
    )
    return OspfSummary(
        instances=[i.get("name") for i in active if i.get("name")],
        router_id=_text(active[0].get("router-id")) if active else None,
        neighbors_total=len(parsed), neighbors_full=len(full),
        not_full=not_full[:MAX_OSPF_LISTED], recently_changed=recent[:MAX_OSPF_LISTED],
    )


def build_bgp(sessions: list[dict], connections: list[dict]) -> list[BgpSession]:
    """Configured BGP connections with their session state. A connection without a session is down."""
    by_name = {s.get("name"): s for s in sessions}
    out = []
    for conn in connections:
        if _bool(conn.get("disabled")):
            continue
        name = conn.get("name")
        # Session rows are named "<connection>-1"
        session = by_name.get(name) or next((s for s in sessions if str(s.get("name", "")).startswith(f"{name}-")), {})
        out.append(BgpSession(
            name=name,
            remote_address=_text(session.get("remote.address")) or _text(conn.get("remote.address")),
            remote_as=_text(session.get("remote.as")) or _text(conn.get("remote.as")),
            established=_bool(session.get("established")),
            uptime=_text(session.get("uptime")),
            prefixes=_int(session.get("prefix-count")),
        ))
    return out


def build_dhcp_servers(servers: list[dict], pools: list[dict]) -> list[DhcpServerInfo]:
    pool_by_name = {p.get("name"): p for p in pools}
    out = []
    for row in servers:
        pool_name = _text(row.get("address-pool"))
        pool = pool_by_name.get(pool_name, {})
        out.append(DhcpServerInfo(
            name=row.get("name", ""), interface=_text(row.get("interface")), disabled=_bool(row.get("disabled")),
            pool=pool_name, pool_used=_int(pool.get("used")), pool_total=_int(pool.get("total")),
            lease_time=_text(row.get("lease-time")),
        ))
    return out


def build_dhcp_relays(rows: list[dict]) -> list[DhcpRelayInfo]:
    return [
        DhcpRelayInfo(
            name=row.get("name", ""), interface=_text(row.get("interface")), disabled=_bool(row.get("disabled")),
            servers=[s.strip() for s in str(row.get("dhcp-server", "")).split(",") if s.strip()],
        )
        for row in rows
    ]


def build_netwatch(rows: list[dict]) -> list[NetwatchProbe]:
    return [
        NetwatchProbe(
            host=row.get("host", ""), comment=_text(row.get("comment")), status=_text(row.get("status")),
            since=_text(row.get("since")), disabled=_bool(row.get("disabled")),
        )
        for row in rows if row.get("host")
    ]


def build_router_health(rows: list[dict]) -> RouterHealth:
    health = RouterHealth()
    for row in rows:
        name, raw = str(row.get("name", "")), row.get("value")
        if name.endswith("-state") and raw not in (None, ""):
            health.states[name.replace("-state", "")] = str(raw)
            continue
        value = _float(raw)
        if value is None:
            continue
        if name in ("cpu-temperature", "temperature", "board-temperature1") and (
            health.temperature_c is None or name == "cpu-temperature"
        ):
            health.temperature_c = value
        elif name.startswith("fan") and name.endswith("speed"):
            health.fans[name.replace("-speed", "")] = int(value)
    return health


def management_vpn(zerotier_interfaces: list[dict]) -> tuple[str | None, bool | None]:
    """("ZeroTier mgmt: OK", True) for the first ZeroTier network, or (None, None) when there is none."""
    for row in zerotier_interfaces:
        if _bool(row.get("disabled")):
            continue
        status_text = _text(row.get("status")) or "unknown"
        label = _text(row.get("network-name")) or _text(row.get("name")) or "network"
        return f"ZeroTier {label}: {status_text}", status_text.upper() == "OK"
    return None, None


def bridge_uplink_port(bridge: str, bridge_ports: list[dict], traffic: dict[str, dict]) -> str | None:
    """The member port a bridge reaches its upstream through: the spanning-tree root port,
    else the busiest member that is in the bridge (a bridge with one cable has no root port)."""
    members = [p for p in bridge_ports if p.get("bridge") == bridge and p.get("status") == "in-bridge" and p.get("interface")]
    if not members:
        return None
    root = next((p["interface"] for p in members if p.get("role") == "root-port"), None)
    if root:
        return root

    def load(port: dict) -> int:
        flow = traffic.get(port["interface"], {})
        return (_int(flow.get("rx-bits-per-second")) or 0) + (_int(flow.get("tx-bits-per-second")) or 0)

    return max(members, key=load)["interface"]


def attach_uplink_details(
    uplinks: list[RouterUplink], interfaces: list[dict], monitors: dict[str, dict], traffic: dict[str, dict],
    addresses: dict[str, str], neighbors: dict[str, tuple[str, str | None]], bridge_ports: list[dict] | None = None,
) -> None:
    by_name = {row.get("name"): row for row in interfaces}
    for uplink in uplinks:
        name = uplink.interface
        if not name:
            continue
        row = by_name.get(name)
        uplink.address = addresses.get(name)
        uplink.link_running = _bool(row.get("running")) if row else None
        flow = traffic.get(name, {})
        uplink.rx_bps, uplink.tx_bps = _int(flow.get("rx-bits-per-second")), _int(flow.get("tx-bits-per-second"))
        # Link speed and the device on the far end belong to the physical port
        port = name
        if row and row.get("type") == "bridge":
            port = bridge_uplink_port(name, bridge_ports or [], traffic) or name
            uplink.physical_port = port if port != name else None
        uplink.link_rate = _text(monitors.get(port, {}).get("rate"))
        neighbor = neighbors.get(port) or neighbors.get(name)
        uplink.neighbor = neighbor[0] if neighbor else None


# -- device read -------------------------------------------------------------

def _collect_sync(device: Device) -> dict:
    """Worker thread: one API connection, prints and one-shot monitors only."""
    connection = get_api_connection(device)
    try:
        api = connection.get_api()

        def safe(path: str) -> list[dict]:
            try:
                return api.get_resource(path).get()
            except Exception as e:  # noqa: BLE001 - menu absent on this package set
                logger.debug(f"router summary: {path} unavailable: {e}")
                return []

        def monitor(path: str, command: str, key: str, names: list[str]) -> dict[str, dict]:
            out: dict[str, dict] = {}
            for start in range(0, len(names), MONITOR_CHUNK):
                chunk = names[start:start + MONITOR_CHUNK]
                try:
                    for row in api.get_resource(path).call(command, {key: ",".join(chunk), "once": ""}):
                        row = dict(row)
                        row.pop("eeprom", None)
                        if row.get("name"):
                            out[row["name"]] = row
                except Exception as e:  # noqa: BLE001
                    logger.debug(f"router summary: {path} {command} failed: {e}")
            return out

        # The call that must work: a failure here means the device is unreachable
        interfaces = api.get_resource("/interface").get()
        running = [r["name"] for r in interfaces
                   if r.get("name") and _bool(r.get("running")) and r.get("type") in LISTED_TYPES]
        physical = [r["name"] for r in interfaces
                    if r.get("name") and _bool(r.get("running")) and r.get("type") in PHYSICAL_TYPES]
        routes = safe("/ip/route")
        board = safe("/system/routerboard")
        tracking = safe("/ip/firewall/connection/tracking")
        return {
            "interfaces": interfaces,
            "monitors": monitor("/interface/ethernet", "monitor", "numbers", physical),
            "traffic": monitor("/interface", "monitor-traffic", "interface", running),
            "routes": routes,
            "addresses": safe("/ip/address"),
            "bridge_ports": safe("/interface/bridge/port"),
            "neighbors": safe("/ip/neighbor"),
            "ospf_instances": safe("/routing/ospf/instance"),
            "ospf_neighbors": safe("/routing/ospf/neighbor"),
            "bgp_sessions": safe("/routing/bgp/session"),
            "bgp_connections": safe("/routing/bgp/connection"),
            "dhcp_servers": safe("/ip/dhcp-server"),
            "pools": safe("/ip/pool"),
            "dhcp_relays": safe("/ip/dhcp-relay"),
            "netwatch": safe("/tool/netwatch"),
            "zerotier": safe("/zerotier/interface"),
            "health": safe("/system/health"),
            "tracking": tracking[0] if tracking else {},
            "model": board[0].get("model") if board else None,
        }
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


def build_summary(data: dict, now: datetime) -> RouterSummary:
    """Everything that does not need the database."""
    addresses = addresses_by_interface(data["addresses"])
    neighbors = neighbors_by_interface(data["neighbors"])
    uplinks = build_uplinks(data["routes"])
    attach_uplink_details(
        uplinks, data["interfaces"], data["monitors"], data["traffic"], addresses, neighbors, data.get("bridge_ports", []),
    )
    vpn_text, vpn_ok = management_vpn(data["zerotier"])
    return RouterSummary(
        success=True, fetched_at=now, model=data["model"],
        uplinks=uplinks,
        interfaces=build_interfaces(data["interfaces"], data["monitors"], data["traffic"], addresses, neighbors),
        route_count=len(data["routes"]) or None,
        ospf=build_ospf(data["ospf_instances"], data["ospf_neighbors"]),
        bgp=build_bgp(data["bgp_sessions"], data["bgp_connections"]),
        dhcp_servers=build_dhcp_servers(data["dhcp_servers"], data["pools"]),
        dhcp_relays=build_dhcp_relays(data["dhcp_relays"]),
        connections=_int(data["tracking"].get("total-entries")),
        connections_max=_int(data["tracking"].get("max-entries")),
        netwatch=build_netwatch(data["netwatch"]),
        management_vpn=vpn_text, management_vpn_ok=vpn_ok,
        health=build_router_health(data["health"]),
    )


async def _link_devices(db, summary: RouterSummary, exclude_id: int) -> None:
    """Point neighbours and OSPF peers at the rosctl devices they are, by identity or management address."""
    rows = (await db.execute(
        select(Device.id, Device.name, Device.identity, Device.host).where(Device.id != exclude_id)
    )).all()
    by_identity: dict[str, tuple[int, str]] = {}
    by_host: dict[str, tuple[int, str]] = {}
    for dev_id, name, identity, host in rows:
        label = identity or name or host
        for key in (identity, name):
            if key:
                by_identity.setdefault(key.strip().lower(), (dev_id, label))
        if host:
            by_host.setdefault(host, (dev_id, label))

    for item in [*summary.uplinks, *summary.interfaces]:
        match = by_identity.get((item.neighbor or "").lower())
        if match:
            item.neighbor_device_id = match[0]
    if summary.ospf:
        for neighbor in [*summary.ospf.not_full, *summary.ospf.recently_changed]:
            match = by_host.get(neighbor.address or "") or by_host.get(neighbor.router_id or "")
            if match:
                neighbor.device_id, neighbor.device_name = match


@router.get("/devices/{device_id}/router", response_model=RouterSummary)
@limiter.limit(RATE_LIMITS["device_command"])
async def get_router_summary(request: Request, device_id: int, db: DB, current_user: CurrentUser):
    """Uplinks, routing sessions, busiest interfaces, DHCP, connection table and health of a router."""
    device = (await db.execute(select(Device).where(Device.id == device_id))).scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    now = datetime.now(timezone.utc)
    if device.connection_mode == "agent":
        return RouterSummary(success=False, error="The router view is only available for direct-mode devices", fetched_at=now)

    try:
        data = await asyncio.to_thread(_collect_sync, device)
    except (routeros_api.exceptions.RouterOsApiConnectionError,
            routeros_api.exceptions.RouterOsApiCommunicationError,
            ConnectionError, TimeoutError, OSError) as e:
        return RouterSummary(success=False, error=f"Connection error: {sanitize_error_message(str(e))}", fetched_at=now)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Router summary failed for device {device_id}: {type(e).__name__}: {e}")
        return RouterSummary(success=False, error=f"Error: {sanitize_error_message(str(e))}", fetched_at=now)

    device.status = "online"
    device.last_seen = now
    await db.commit()

    summary = build_summary(data, now)
    await _link_devices(db, summary, device.id)
    return summary
