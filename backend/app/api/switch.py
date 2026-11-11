"""
Switch Simple view: every physical port with its link, power, optics, VLANs and what is
plugged into it.

One RouterOS API connection reads the interface tables, one `monitor` over all ethernet
ports (link rate and SFP diagnostics), PoE state where the model has it, bridge ports and
VLANs, the bridge host table (MACs per port) and LLDP/CDP/MNDP neighbours. MACs are then
named from the database: active Kea leases and devices rosctl manages.

The builders below are pure functions over RouterOS rows so they can be unit tested with
rows captured from real switches.
"""
import asyncio
import logging
import re
from collections import defaultdict
from datetime import datetime, timezone

import routeros_api
from fastapi import APIRouter, HTTPException, Request, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.api.devices import get_api_connection, sanitize_error_message
from app.core.kea_client import normalize_mac
from app.core.mac_vendor import lookup_vendor
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.models import Device
from app.models.kea_lease import KeaLeaseRecord
from app.schemas.switch import (
    PortHost,
    PortNeighbor,
    PortPoe,
    PortSfp,
    SwitchHealth,
    SwitchPort,
    SwitchSummary,
)

logger = logging.getLogger(__name__)

router = APIRouter()

MAX_HOSTS_PER_PORT = 8          # named in the response; hosts_count carries the full number
MONITOR_CHUNK = 32              # ports per monitor call
FCS_ERROR_NOTE_THRESHOLD = 1    # any CRC error on a wired port is worth showing
LINK_FLAP_THRESHOLD = 10        # link-downs since boot before a port is called flapping


# -- value helpers -----------------------------------------------------------

def _bool(value) -> bool:
    return str(value).lower() in ("true", "yes", "1")


def _opt_bool(value) -> bool | None:
    return None if value is None else _bool(value)


def _int(value) -> int | None:
    try:
        return int(str(value).strip())
    except (TypeError, ValueError):
        return None


def _float(value) -> float | None:
    try:
        return float(str(value).strip())
    except (TypeError, ValueError):
        return None


def _whole(value) -> int | None:
    """Integer from a value RouterOS may print with decimals ('1310', '1310.00')."""
    number = _float(value)
    return None if number is None else int(round(number))


def _text(value) -> str | None:
    if value is None:
        return None
    value = str(value).strip()
    return value or None


_RATE = re.compile(r"^(\d+(?:\.\d+)?)\s*([MG])bps$", re.IGNORECASE)
_ADVERTISED = re.compile(r"(\d+(?:\.\d+)?)([MG])-base", re.IGNORECASE)


def rate_to_mbps(rate: str | None) -> int | None:
    """'1Gbps' → 1000, '100Mbps' → 100, '2.5Gbps' → 2500."""
    match = _RATE.match((rate or "").strip())
    if not match:
        return None
    return int(float(match.group(1)) * (1000 if match.group(2).upper() == "G" else 1))


def max_advertised_mbps(modes: str | None) -> int | None:
    """Fastest mode in a list like '10M-baseT-half,100M-baseT-full,1G-baseT-full'."""
    best = 0
    for value, unit in _ADVERTISED.findall(modes or ""):
        best = max(best, int(float(value) * (1000 if unit.upper() == "G" else 1)))
    return best or None


_KINDS = (
    (re.compile(r"^qsfp", re.I), "qsfp"),
    (re.compile(r"^sfp28", re.I), "sfp28"),
    (re.compile(r"^sfp-?sfpplus", re.I), "sfp+"),
    (re.compile(r"^sfpplus", re.I), "sfp+"),
    (re.compile(r"^sfp", re.I), "sfp"),
    (re.compile(r"^combo", re.I), "combo"),
    (re.compile(r"^ether", re.I), "rj45"),
)


def port_kind(default_name: str | None) -> tuple[str, int | None]:
    """('rj45', 5) for ether5, ('sfp+', 1) for sfp-sfpplus1, ('sfp', 9) for sfp9."""
    name = default_name or ""
    kind = next((k for pattern, k in _KINDS if pattern.search(name)), "other")
    # The port number follows the family name: sfp28-2 is port 2, qsfpplus1-1 is port 1 (lane 1)
    family = re.match(r"^(?:sfp28|qsfp28|qsfpplus|qsfp)-?(\d+)", name, re.IGNORECASE)
    digits = family or re.search(r"(\d+)$", name)
    return kind, int(digits.group(1)) if digits else None


def primary_interface(value: str | None) -> str | None:
    """Neighbour rows list 'sfp-sfpplus1,bridge': the first entry is the physical port."""
    first = (value or "").split(",")[0].strip()
    return first or None


# -- builders ----------------------------------------------------------------

def build_sfp(monitor: dict) -> PortSfp | None:
    if "sfp-module-present" not in monitor:
        return None
    return PortSfp(
        present=_bool(monitor.get("sfp-module-present")),
        vendor=_text(monitor.get("sfp-vendor-name")),
        part_number=_text(monitor.get("sfp-vendor-part-number")),
        serial=_text(monitor.get("sfp-vendor-serial")),
        wavelength_nm=_whole(monitor.get("sfp-wavelength")),
        temperature_c=_float(monitor.get("sfp-temperature")),
        tx_power_dbm=_float(monitor.get("sfp-tx-power")),
        rx_power_dbm=_float(monitor.get("sfp-rx-power")),
        rx_loss=_opt_bool(monitor.get("sfp-rx-loss")),
        tx_fault=_opt_bool(monitor.get("sfp-tx-fault")),
    )


def build_poe(config: dict | None, monitor: dict | None) -> PortPoe | None:
    if config is None and monitor is None:
        return None
    config, monitor = config or {}, monitor or {}
    return PortPoe(
        mode=_text(monitor.get("poe-out") or config.get("poe-out")),
        status=_text(monitor.get("poe-out-status")),
        watts=_float(monitor.get("poe-out-power")),
        voltage=_float(monitor.get("poe-out-voltage")),
        current_ma=_int(monitor.get("poe-out-current")),
    )


def vlan_membership(vlan_rows: list[dict]) -> tuple[dict[str, list[int]], dict[str, list[int]]]:
    """({port: tagged vlan ids}, {port: untagged vlan ids}) from /interface/bridge/vlan."""
    tagged: dict[str, set[int]] = defaultdict(set)
    untagged: dict[str, set[int]] = defaultdict(set)
    for row in vlan_rows:
        if _bool(row.get("disabled")):
            continue
        ids = [_int(v) for v in str(row.get("vlan-ids", "")).split(",")]
        ids = [v for v in ids if v is not None]
        for port in str(row.get("tagged", "")).split(","):
            if port.strip():
                tagged[port.strip()].update(ids)
        for port in str(row.get("untagged", "")).split(","):
            if port.strip():
                untagged[port.strip()].update(ids)
    return ({p: sorted(v) for p, v in tagged.items()}, {p: sorted(v) for p, v in untagged.items()})


def port_mode(tagged: list[int], pvid: int | None) -> str | None:
    """trunk when the port carries tagged VLANs, access when it only has a PVID."""
    if tagged:
        return "trunk"
    if pvid is not None:
        return "access"
    return None


def hosts_by_port(host_rows: list[dict]) -> dict[str, list[str]]:
    """{port: [MAC, …]} of addresses learned from the wire (the switch's own MACs excluded)."""
    out: dict[str, list[str]] = defaultdict(list)
    for row in host_rows:
        if _bool(row.get("local")) or _bool(row.get("invalid")) or _bool(row.get("disabled")):
            continue
        port = row.get("on-interface") or row.get("interface")
        mac = normalize_mac(row.get("mac-address"))
        if port and mac and mac not in out[port]:
            out[port].append(mac)
    return out


def neighbors_by_port(neighbor_rows: list[dict], physical: set[str]) -> dict[str, PortNeighbor]:
    """One neighbour per physical port, preferring LLDP (it names the far port exactly)."""
    out: dict[str, PortNeighbor] = {}
    for row in neighbor_rows:
        port = primary_interface(row.get("interface"))
        if port not in physical:
            continue  # seen on a VLAN or the bridge: could be anywhere behind an uplink
        discovered = _text(row.get("discovered-by")) or ""
        existing = out.get(port)
        if existing is not None and not ("lldp" in discovered and "lldp" not in (existing.discovered_by or "")):
            continue
        remote = _text(row.get("interface-name"))
        out[port] = PortNeighbor(
            identity=_text(row.get("identity")),
            board=_text(row.get("board")),
            version=(_text(row.get("version")) or "").split(" ")[0] or None,
            mac_address=normalize_mac(row.get("mac-address")),
            address=_text(row.get("address4")) or _text(row.get("address")),
            remote_port=remote.split("/")[-1] if remote else None,
            discovered_by=discovered or None,
        )
    return out


def port_issues(port: SwitchPort) -> list[str]:
    """Faults worth a second look, most serious first. These turn a port red."""
    issues: list[str] = []
    poe_status = (port.poe.status or "") if port.poe else ""
    if poe_status and poe_status not in ("powered-on", "waiting-for-load", "disabled", "off"):
        issues.append(f"PoE fault: {poe_status}")
    if port.sfp and port.sfp.present:
        if port.sfp.tx_fault:
            issues.append("Optic reports a transmit fault")
        if port.sfp.rx_loss:
            issues.append("Optic receives no light")
    # A copper link below the port's best speed is not listed here: it is its own, milder
    # state (orange on the panel), derived from rate_mbps < max_rate_mbps.
    if port.running and port.full_duplex is False:
        issues.append("Running half duplex")
    if port.rx_errors >= FCS_ERROR_NOTE_THRESHOLD:
        issues.append(f"{port.rx_errors} receive errors since boot")
    if port.link_downs is not None and port.link_downs >= LINK_FLAP_THRESHOLD:
        issues.append(f"Link dropped {port.link_downs} times since boot")
    return issues


def build_ports(
    interfaces: list[dict], ethernet: list[dict], monitors: dict[str, dict],
    poe_config: dict[str, dict], poe_monitor: dict[str, dict],
    bridge_ports: list[dict], vlan_rows: list[dict],
) -> list[SwitchPort]:
    """Physical ports in faceplate order, without neighbours or hosts (added afterwards)."""
    iface_by_name = {row.get("name"): row for row in interfaces}
    bridge_by_port = {row.get("interface"): row for row in bridge_ports}
    tagged, _untagged = vlan_membership(vlan_rows)
    has_poe = bool(poe_config or poe_monitor)

    ports: list[SwitchPort] = []
    for eth in ethernet:
        name = eth.get("name")
        if not name:
            continue
        iface = iface_by_name.get(name, {})
        monitor = monitors.get(name, {})
        bridge = bridge_by_port.get(name, {})
        kind, number = port_kind(eth.get("default-name") or name)
        rate = _text(monitor.get("rate"))
        pvid = _int(bridge.get("pvid"))
        port_tagged = tagged.get(name, [])
        rx_errors = sum(_int(eth.get(k)) or 0 for k in ("rx-fcs-error", "rx-fragment", "rx-jabber", "rx-too-short", "rx-too-long"))
        tx_errors = sum(_int(eth.get(k)) or 0 for k in ("tx-collision", "tx-late-collision", "tx-underrun"))
        port = SwitchPort(
            name=name,
            default_name=_text(eth.get("default-name")),
            kind=kind,
            number=number,
            comment=_text(iface.get("comment")) or _text(eth.get("comment")),
            disabled=_bool(iface.get("disabled", eth.get("disabled"))),
            running=_bool(iface.get("running", eth.get("running"))),
            status=_text(monitor.get("status")),
            rate=rate,
            rate_mbps=rate_to_mbps(rate),
            max_rate_mbps=max_advertised_mbps(monitor.get("supported") or eth.get("advertise")),
            full_duplex=_opt_bool(monitor.get("full-duplex")),
            link_downs=_int(iface.get("link-downs")),
            last_link_up=_text(iface.get("last-link-up-time")),
            last_link_down=_text(iface.get("last-link-down-time")),
            rx_bytes=_int(iface.get("rx-byte")) or 0,
            tx_bytes=_int(iface.get("tx-byte")) or 0,
            rx_errors=rx_errors,
            tx_errors=tx_errors,
            pvid=pvid,
            mode=port_mode(port_tagged, pvid) if bridge else None,
            tagged_vlans=port_tagged,
            stp_role=_text(bridge.get("role")),
            is_uplink=_text(bridge.get("role")) == "root-port",
            poe=build_poe(poe_config.get(name), poe_monitor.get(name)) if has_poe and name in poe_config else None,
            sfp=build_sfp(monitor),
        )
        ports.append(port)

    ports = merge_qsfp_lanes(ports)
    order = {"rj45": 0, "combo": 1, "sfp": 2, "sfp+": 3, "sfp28": 4, "qsfp": 5, "other": 6}
    ports.sort(key=lambda p: (order.get(p.kind, 9), p.number if p.number is not None else 10_000, p.name))
    return ports


_LANE = re.compile(r"^(.*?)-(\d+)$")


def format_rate(mbps: int | None) -> str | None:
    if not mbps:
        return None
    if mbps >= 1000:
        gbps = mbps / 1000
        return f"{int(gbps) if gbps == int(gbps) else gbps:g}Gbps"
    return f"{mbps}Mbps"


def merge_qsfp_lanes(ports: list[SwitchPort]) -> list[SwitchPort]:
    """Collapse the four lane interfaces of a QSFP cage (qsfpplus1-1 … qsfpplus1-4) into one port.

    RouterOS exposes every lane as its own ethernet interface, but on the front panel it is a
    single cage. The merged port is up when any lane is, its speed is the sum of the lanes
    that are up (4 x 10G reads as 40Gbps), and counters are added together.
    """
    merged: list[SwitchPort] = []
    cages: dict[tuple[str, int | None], list[SwitchPort]] = {}
    for port in ports:
        match = _LANE.match(port.default_name or port.name) if port.kind == "qsfp" else None
        if not match:
            merged.append(port)
            continue
        cages.setdefault((match.group(1), port.number), []).append(port)

    for (base, number), lanes in cages.items():
        lanes.sort(key=lambda p: p.name)
        up = [p for p in lanes if p.running]
        lead = (up or lanes)[0]
        rate_mbps = sum(p.rate_mbps or 0 for p in up) or None
        max_mbps = sum(p.max_rate_mbps or 0 for p in lanes) or None
        merged.append(lead.model_copy(update={
            "name": base, "default_name": base, "number": number, "lanes": [p.name for p in lanes],
            "running": bool(up), "disabled": all(p.disabled for p in lanes),
            "status": "link-ok" if up else lead.status,
            "rate": format_rate(rate_mbps), "rate_mbps": rate_mbps, "max_rate_mbps": max_mbps,
            "comment": next((p.comment for p in lanes if p.comment), None),
            "link_downs": max((p.link_downs or 0 for p in lanes), default=0),
            "rx_bytes": sum(p.rx_bytes for p in lanes), "tx_bytes": sum(p.tx_bytes for p in lanes),
            "rx_errors": sum(p.rx_errors for p in lanes), "tx_errors": sum(p.tx_errors for p in lanes),
            "is_uplink": any(p.is_uplink for p in lanes),
            "stp_role": next((p.stp_role for p in lanes if p.stp_role), None),
            "sfp": next((p.sfp for p in lanes if p.sfp and p.sfp.present), lead.sfp),
        }))
    return merged


def build_health(rows: list[dict]) -> SwitchHealth:
    health = SwitchHealth()
    for row in rows:
        name, value = str(row.get("name", "")), _float(row.get("value"))
        if value is None:
            continue
        if name in ("temperature", "board-temperature1", "cpu-temperature") and health.temperature_c is None:
            health.temperature_c = value
        elif name.startswith("psu") and name.endswith("voltage"):
            health.psu_voltages[name.replace("-voltage", "")] = value
        elif name.startswith("fan") and name.endswith("speed"):
            health.fans[name.replace("-speed", "")] = int(value)
    return health


# -- device read -------------------------------------------------------------

def _collect_sync(device: Device) -> dict:
    """Worker thread: one API connection, all queries."""
    connection = get_api_connection(device)
    try:
        api = connection.get_api()

        def safe(path: str) -> list[dict]:
            try:
                return api.get_resource(path).get()
            except Exception as e:  # noqa: BLE001 - menu absent on this model
                logger.debug(f"switch summary: {path} unavailable: {e}")
                return []

        def monitor(path: str, names: list[str]) -> dict[str, dict]:
            out: dict[str, dict] = {}
            for start in range(0, len(names), MONITOR_CHUNK):
                chunk = names[start:start + MONITOR_CHUNK]
                try:
                    rows = api.get_resource(path).call("monitor", {"numbers": ",".join(chunk), "once": ""})
                    for row in rows:
                        row = dict(row)
                        row.pop("eeprom", None)  # hex dump of the optic's EEPROM: large and unused
                        if row.get("name"):
                            out[row["name"]] = row
                except Exception as e:  # noqa: BLE001
                    logger.debug(f"switch summary: {path} monitor failed: {e}")
            return out

        # The two calls that must work: a failure here means the device is unreachable
        interfaces = api.get_resource("/interface").get()
        ethernet = api.get_resource("/interface/ethernet").get()
        names = [row["name"] for row in ethernet if row.get("name")]

        poe_rows = safe("/interface/ethernet/poe")
        poe_config = {row["name"]: row for row in poe_rows if row.get("name")}
        board = safe("/system/routerboard")
        return {
            "interfaces": interfaces,
            "ethernet": ethernet,
            "monitors": monitor("/interface/ethernet", names),
            "poe_config": poe_config,
            "poe_monitor": monitor("/interface/ethernet/poe", list(poe_config)) if poe_config else {},
            "bridge_ports": safe("/interface/bridge/port"),
            "vlans": safe("/interface/bridge/vlan"),
            "hosts": safe("/interface/bridge/host"),
            "neighbors": safe("/ip/neighbor"),
            "health": safe("/system/health"),
            "model": (board[0].get("model") if board else None),
        }
    finally:
        try:
            connection.disconnect()
        except Exception:  # noqa: BLE001
            pass


# -- naming MACs from the database ------------------------------------------

async def _device_index(db, exclude_id: int) -> tuple[dict[str, tuple], dict[str, tuple]]:
    """({MAC: (id, name, role)}, {identity lower: (id, name, role)}) for devices rosctl manages."""
    by_mac: dict[str, tuple] = {}
    by_identity: dict[str, tuple] = {}
    rows = await db.execute(
        select(Device.id, Device.name, Device.identity, Device.host, Device.device_role,
               Device.mac_address, Device.interface_macs).where(Device.id != exclude_id)
    )
    for dev_id, name, identity, host, role, mac, macs in rows:
        entry = (dev_id, identity or name or host, role)
        for candidate in [mac, *(macs or [])]:
            normalized = normalize_mac(candidate)
            if normalized:
                by_mac.setdefault(normalized, entry)
        for key in (identity, name):
            if key:
                by_identity.setdefault(key.strip().lower(), entry)
    return by_mac, by_identity


async def _lease_index(db, macs: list[str]) -> dict[str, tuple]:
    if not macs:
        return {}
    rows = await db.execute(
        select(KeaLeaseRecord.mac, KeaLeaseRecord.id, KeaLeaseRecord.hostname, KeaLeaseRecord.ip_address)
        .where(KeaLeaseRecord.mac.in_(macs), KeaLeaseRecord.active.is_(True))
    )
    return {mac: (lease_id, hostname, str(ip) if ip is not None else None) for mac, lease_id, hostname, ip in rows}


def attach_connections(
    ports: list[SwitchPort], hosts: dict[str, list[str]], neighbors: dict[str, PortNeighbor],
    devices_by_mac: dict[str, tuple], devices_by_identity: dict[str, tuple], leases: dict[str, tuple],
) -> None:
    """Fill neighbour, hosts and issues on each port. Managed devices are listed first."""
    for port in ports:
        # A merged QSFP cage answers for its lane interfaces too
        names = [port.name, *port.lanes]
        neighbor = next((neighbors[n] for n in names if n in neighbors), None)
        if neighbor is not None:
            match = devices_by_mac.get(neighbor.mac_address or "") or devices_by_identity.get((neighbor.identity or "").lower())
            if match:
                neighbor.device_id, neighbor.device_name = match[0], match[1]
            port.neighbor = neighbor

        macs = list(dict.fromkeys(mac for n in names for mac in hosts.get(n, [])))
        port.hosts_count = len(macs)
        named: list[PortHost] = []
        for mac in macs:
            device = devices_by_mac.get(mac)
            lease = leases.get(mac)
            named.append(PortHost(
                mac_address=mac,
                vendor=lookup_vendor(mac),
                hostname=lease[1] if lease else None,
                ip_address=lease[2] if lease else None,
                lease_id=lease[0] if lease else None,
                device_id=device[0] if device else None,
                device_name=device[1] if device else None,
                device_role=device[2] if device else None,
            ))
        named.sort(key=lambda h: (h.device_id is None, h.hostname is None, h.mac_address))
        port.hosts = named[:MAX_HOSTS_PER_PORT]
        port.issues = port_issues(port)


def summarize(ports: list[SwitchPort], model: str | None, health_rows: list[dict], now: datetime) -> SwitchSummary:
    powered = [p for p in ports if p.poe and p.poe.status == "powered-on"]
    has_poe = any(p.poe is not None for p in ports)
    return SwitchSummary(
        success=True, fetched_at=now, model=model, ports=ports,
        ports_up=sum(1 for p in ports if p.running), ports_total=len(ports),
        hosts_total=sum(p.hosts_count for p in ports if not p.is_uplink and p.neighbor is None),
        has_poe=has_poe,
        poe_watts=round(sum(p.poe.watts or 0 for p in powered), 1) if has_poe else None,
        poe_ports_powered=len(powered),
        uplinks=[p.name for p in ports if p.is_uplink],
        health=build_health(health_rows),
    )


@router.get("/devices/{device_id}/switch", response_model=SwitchSummary)
@limiter.limit(RATE_LIMITS["device_command"])
async def get_switch_summary(request: Request, device_id: int, db: DB, current_user: CurrentUser):
    """Every physical port of a switch with link, PoE, optics, VLANs and connected devices."""
    device = (await db.execute(select(Device).where(Device.id == device_id))).scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")
    now = datetime.now(timezone.utc)
    if device.connection_mode == "agent":
        return SwitchSummary(success=False, error="The switch view is only available for direct-mode devices", fetched_at=now)

    try:
        data = await asyncio.to_thread(_collect_sync, device)
    except (routeros_api.exceptions.RouterOsApiConnectionError,
            routeros_api.exceptions.RouterOsApiCommunicationError,
            ConnectionError, TimeoutError, OSError) as e:
        return SwitchSummary(success=False, error=f"Connection error: {sanitize_error_message(str(e))}", fetched_at=now)
    except Exception as e:  # noqa: BLE001
        logger.warning(f"Switch summary failed for device {device_id}: {type(e).__name__}: {e}")
        return SwitchSummary(success=False, error=f"Error: {sanitize_error_message(str(e))}", fetched_at=now)

    device.status = "online"
    device.last_seen = now
    await db.commit()

    ports = build_ports(
        data["interfaces"], data["ethernet"], data["monitors"], data["poe_config"], data["poe_monitor"],
        data["bridge_ports"], data["vlans"],
    )
    physical = {name for p in ports for name in (p.name, *p.lanes)}
    hosts = {port: macs for port, macs in hosts_by_port(data["hosts"]).items() if port in physical}
    neighbors = neighbors_by_port(data["neighbors"], physical)
    devices_by_mac, devices_by_identity = await _device_index(db, device.id)
    # Only the MACs that will be shown need a lease lookup: the first few per port
    shown = sorted({mac for macs in hosts.values() for mac in macs})
    leases = await _lease_index(db, shown)
    attach_connections(ports, hosts, neighbors, devices_by_mac, devices_by_identity, leases)
    return summarize(ports, data["model"], data["health"], now)
