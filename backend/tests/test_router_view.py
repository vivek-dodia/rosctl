"""Router Simple view builders, fed with rows shaped like the ones real CCR2004 routers return.

Addresses are documentation ranges (RFC 5737 / RFC 6598); identities are made up.
"""
from datetime import datetime, timezone

from app.api.router_view import (
    attach_uplink_details,
    bridge_uplink_port,
    build_bgp,
    build_dhcp_relays,
    build_dhcp_servers,
    build_interfaces,
    build_netwatch,
    build_ospf,
    build_router_health,
    build_summary,
    build_uplinks,
    interface_of,
    management_vpn,
    neighbors_by_interface,
    route_source,
)

ROUTES = [
    {"dst-address": "0.0.0.0/0", "gateway": "10.0.69.25", "immediate-gw": "10.0.69.25%ether1", "distance": "100",
     "active": "false", "dhcp": "true", "vrf-interface": "ether1"},
    {"dst-address": "0.0.0.0/0", "gateway": "198.51.100.102", "immediate-gw": "198.51.100.102%sfp-sfpplus3", "distance": "1",
     "active": "true", "static": "true", "comment": "Default route"},
    {"dst-address": "0.0.0.0/0", "gateway": "203.0.113.1", "distance": "5", "disabled": "true", "static": "true"},
    {"dst-address": "192.0.2.0/24", "gateway": "vlan10", "connect": "true", "active": "true"},
]


def test_route_helpers():
    assert route_source({"static": "true"}) == "static"
    assert route_source({"dhcp": "true"}) == "dhcp"
    assert route_source({"ospf": "true", "static": "false"}) == "ospf"
    assert route_source({}) == "other"
    assert interface_of({"immediate-gw": "198.51.100.102%sfp-sfpplus3"}) == "sfp-sfpplus3"
    assert interface_of({"immediate-gw": "lte1"}) == "lte1"
    assert interface_of({"vrf-interface": "ether1"}) == "ether1"
    assert interface_of({}) is None


def test_uplinks_active_first_then_standby_and_no_disabled_routes():
    uplinks = build_uplinks(ROUTES)
    assert [(u.interface, u.active, u.distance, u.source) for u in uplinks] == [
        ("sfp-sfpplus3", True, 1, "static"), ("ether1", False, 100, "dhcp"),
    ]
    assert uplinks[0].comment == "Default route"
    assert build_uplinks([ROUTES[3]]) == []


INTERFACES = [
    {"name": "sfp-sfpplus3", "type": "ether", "running": "true", "comment": "WAN", "link-downs": "5"},
    {"name": "ether1", "type": "ether", "running": "true", "link-downs": "0"},
    {"name": "sfp-sfpplus8", "type": "ether", "running": "true", "link-downs": "57"},
    {"name": "sfp-sfpplus9", "type": "ether", "running": "false"},
    {"name": "BR-WAN", "type": "bridge", "running": "true"},
    {"name": "vlan10", "type": "vlan", "running": "true"},
    {"name": "lo", "type": "loopback", "running": "true"},
    {"name": "zerotier1", "type": "zerotier", "running": "true"},
    {"name": "ether5", "type": "ether", "running": "true", "disabled": "true"},
]
MONITORS = {
    "sfp-sfpplus3": {"name": "sfp-sfpplus3", "rate": "10Gbps", "sfp-vendor-part-number": "6C-SFP+-LR", "sfp-rx-power": "-2.431", "sfp-tx-power": "-1.9"},
    "ether1": {"name": "ether1", "rate": "1Gbps"},
    "sfp-sfpplus8": {"name": "sfp-sfpplus8", "rate": "10Gbps"},
}
TRAFFIC = {
    "sfp-sfpplus3": {"rx-bits-per-second": "1059965080", "tx-bits-per-second": "128243944"},
    "ether1": {"rx-bits-per-second": "0", "tx-bits-per-second": "0"},
    "sfp-sfpplus8": {"rx-bits-per-second": "4123640", "tx-bits-per-second": "79441152"},
    "BR-WAN": {"rx-bits-per-second": "350192", "tx-bits-per-second": "497872"},
    "vlan10": {"rx-bits-per-second": "111480528", "tx-bits-per-second": "1026575520"},
}
NEIGHBORS = [
    {"interface": "ether1", "identity": "site.SR01", "mac-address": "02:AA:00:00:00:01", "discovered-by": "cdp,lldp,mndp"},
    {"interface": "sfp-sfpplus8,BR_LAN", "identity": "site.SW01", "mac-address": "02:AA:00:00:00:02", "discovered-by": "mndp"},
    {"interface": "sfp-sfpplus8,BR_LAN", "identity": "site.SW01-lldp", "mac-address": "02:AA:00:00:00:02", "discovered-by": "lldp"},
    {"interface": "sfp-sfpplus3", "identity": "", "mac-address": "02:AA:00:00:00:03", "discovered-by": "lldp"},
]


def test_neighbors_by_interface_prefers_lldp_and_needs_a_name():
    found = neighbors_by_interface(NEIGHBORS)
    assert found == {"ether1": ("site.SR01", "02:AA:00:00:00:01"), "sfp-sfpplus8": ("site.SW01-lldp", "02:AA:00:00:00:02")}


def test_interfaces_running_only_busiest_first():
    addresses = {"sfp-sfpplus3": "198.51.100.103/31", "vlan10": "192.0.2.1/24"}
    listed = build_interfaces(INTERFACES, MONITORS, TRAFFIC, addresses, neighbors_by_interface(NEIGHBORS))
    assert [i.name for i in listed] == ["sfp-sfpplus3", "vlan10", "sfp-sfpplus8", "BR-WAN", "ether1"]
    wan = listed[0]
    assert (wan.rate, wan.rx_bps, wan.tx_bps, wan.comment, wan.address) == ("10Gbps", 1059965080, 128243944, "WAN", "198.51.100.103/31")
    assert (wan.sfp_part, wan.sfp_rx_power_dbm, wan.link_downs) == ("6C-SFP+-LR", -2.431, 5)
    assert listed[2].neighbor == "site.SW01-lldp" and listed[2].link_downs == 57
    # Loopback, ZeroTier, down and disabled interfaces are not listed
    assert not {"lo", "zerotier1", "sfp-sfpplus9", "ether5"} & {i.name for i in listed}


def test_uplink_details_on_a_routed_port():
    uplinks = build_uplinks(ROUTES)
    attach_uplink_details(uplinks, INTERFACES, MONITORS, TRAFFIC, {"sfp-sfpplus3": "198.51.100.103/31", "ether1": "10.0.69.26/30"},
                          neighbors_by_interface(NEIGHBORS))
    wan, backup = uplinks
    assert (wan.link_running, wan.link_rate, wan.address, wan.rx_bps, wan.physical_port) == (True, "10Gbps", "198.51.100.103/31", 1059965080, None)
    assert (backup.link_rate, backup.neighbor, backup.rx_bps) == ("1Gbps", "site.SR01", 0)


BRIDGE_PORTS = [
    {"interface": "sfp-sfpplus8", "bridge": "BR-WAN", "role": "root-port", "status": "in-bridge"},
    {"interface": "ether1", "bridge": "BR-WAN", "role": "designated-port", "status": "in-bridge"},
    {"interface": "sfp-sfpplus9", "bridge": "BR-WAN", "status": "inactive"},
    {"interface": "sfp-sfpplus3", "bridge": "BR-LAN", "role": "designated-port", "status": "in-bridge"},
]


def test_bridge_uplink_port():
    assert bridge_uplink_port("BR-WAN", BRIDGE_PORTS, TRAFFIC) == "sfp-sfpplus8"
    # No root port: the busiest member that is in the bridge
    no_root = [{**p, "role": "designated-port"} for p in BRIDGE_PORTS]
    assert bridge_uplink_port("BR-WAN", no_root, TRAFFIC) == "sfp-sfpplus8"
    assert bridge_uplink_port("BR-LAN", BRIDGE_PORTS, TRAFFIC) == "sfp-sfpplus3"
    assert bridge_uplink_port("BR-NONE", BRIDGE_PORTS, TRAFFIC) is None


def test_uplink_on_a_bridge_takes_speed_and_neighbour_from_its_member_port():
    routes = [{"dst-address": "0.0.0.0/0", "gateway": "203.0.113.33", "immediate-gw": "203.0.113.33%BR-WAN",
               "distance": "1", "active": "true", "static": "true"}]
    uplinks = build_uplinks(routes)
    attach_uplink_details(uplinks, INTERFACES, MONITORS, TRAFFIC, {"BR-WAN": "203.0.113.34/29"},
                          neighbors_by_interface(NEIGHBORS), BRIDGE_PORTS)
    wan = uplinks[0]
    assert (wan.interface, wan.physical_port, wan.link_rate, wan.neighbor) == ("BR-WAN", "sfp-sfpplus8", "10Gbps", "site.SW01-lldp")
    assert (wan.rx_bps, wan.tx_bps, wan.address) == (350192, 497872, "203.0.113.34/29")   # traffic is the bridge's own


def ospf_neighbor(address, state="Full", adjacency="2w1d10h", changes="5"):
    return {"address": address, "router-id": address, "state": state, "adjacency": adjacency, "state-changes": changes}


def test_ospf_counts_and_lists_the_neighbours_worth_looking_at():
    neighbors = [ospf_neighbor(f"192.0.2.{i}") for i in range(10, 20)]
    neighbors += [ospf_neighbor("192.0.2.50", state="Init", adjacency=""), ospf_neighbor("192.0.2.51", state="ExStart", adjacency="")]
    neighbors += [ospf_neighbor("192.0.2.60", adjacency="12m5s", changes="41"), ospf_neighbor("192.0.2.61", adjacency="45s")]
    ospf = build_ospf([{"name": "core", "router-id": "192.0.2.1"}], neighbors)
    assert (ospf.instances, ospf.router_id, ospf.neighbors_total, ospf.neighbors_full) == (["core"], "192.0.2.1", 14, 12)
    assert [(n.address, n.state) for n in ospf.not_full] == [("192.0.2.50", "Init"), ("192.0.2.51", "ExStart")]
    # Most recently established first
    assert [(n.address, n.adjacency_seconds) for n in ospf.recently_changed] == [("192.0.2.61", 45), ("192.0.2.60", 725)]
    assert ospf.recently_changed[1].state_changes == 41


def test_ospf_absent_when_the_router_does_not_run_it():
    assert build_ospf([], []) is None
    assert build_ospf([{"name": "old", "disabled": "true"}], []) is None
    quiet = build_ospf([{"name": "core", "router-id": "192.0.2.1"}], [])
    assert quiet.neighbors_total == 0 and quiet.not_full == []


def test_bgp_connection_without_a_session_is_down():
    connections = [
        {"name": "transit", "remote.address": "198.51.100.1", "remote.as": "64500"},
        {"name": "peer", "remote.address": "198.51.100.9", "remote.as": "64501"},
        {"name": "old", "remote.address": "198.51.100.20", "disabled": "true"},
    ]
    sessions = [{"name": "transit-1", "remote.address": "198.51.100.1", "remote.as": "64500", "established": "true",
                 "uptime": "3w2d", "prefix-count": "912345"}]
    bgp = build_bgp(sessions, connections)
    assert [(s.name, s.established, s.prefixes, s.uptime) for s in bgp] == [("transit", True, 912345, "3w2d"), ("peer", False, None, None)]
    assert bgp[1].remote_as == "64501"
    assert build_bgp([], []) == []


def test_dhcp_servers_with_pool_usage_and_relays():
    servers = build_dhcp_servers(
        [{"name": "CGNAT", "interface": "BR-CGNAT", "address-pool": "cgnat-pool", "lease-time": "30m"},
         {"name": "mgmt", "interface": "vlan10", "address-pool": "static-only", "disabled": "true"}],
        [{"name": "cgnat-pool", "total": "194", "used": "16", "available": "178"}],
    )
    assert [(s.name, s.pool_used, s.pool_total, s.disabled) for s in servers] == [("CGNAT", 16, 194, False), ("mgmt", None, None, True)]
    relays = build_dhcp_relays([{"name": "relay-ap", "interface": "vlan50", "dhcp-server": "192.0.2.248, 192.0.2.197"}])
    assert (relays[0].interface, relays[0].servers) == ("vlan50", ["192.0.2.248", "192.0.2.197"])


def test_netwatch_and_management_vpn():
    probes = build_netwatch([
        {"host": "192.0.2.53", "status": "up", "since": "2026-11-08 22:17:18", "comment": "resolver"},
        {"host": "198.51.100.7", "status": "down", "since": "2026-05-08 17:10:55", "comment": "monitoring", "disabled": "false"},
        {"status": "up"},
    ])
    assert [(p.host, p.status, p.comment) for p in probes] == [("192.0.2.53", "up", "resolver"), ("198.51.100.7", "down", "monitoring")]
    assert management_vpn([{"name": "zerotier1", "network-name": "mgmt", "status": "OK"}]) == ("ZeroTier mgmt: OK", True)
    assert management_vpn([{"name": "zerotier1", "status": "ACCESS_DENIED"}]) == ("ZeroTier zerotier1: ACCESS_DENIED", False)
    assert management_vpn([]) == (None, None)
    assert management_vpn([{"name": "zt", "status": "OK", "disabled": "true"}]) == (None, None)


def test_router_health_keeps_states_and_prefers_cpu_temperature():
    health = build_router_health([
        {"name": "board-temperature1", "value": "24", "type": "C"},
        {"name": "cpu-temperature", "value": "48", "type": "C"},
        {"name": "fan-state", "value": "ok"},
        {"name": "fan1-speed", "value": "3915", "type": "RPM"},
        {"name": "psu1-state", "value": "ok"},
        {"name": "psu2-state", "value": "fail"},
    ])
    assert health.temperature_c == 48.0
    assert health.fans == {"fan1": 3915}
    assert health.states == {"fan": "ok", "psu1": "ok", "psu2": "fail"}


def test_build_summary_end_to_end():
    data = {
        "interfaces": INTERFACES, "monitors": MONITORS, "traffic": TRAFFIC, "routes": ROUTES,
        "addresses": [{"interface": "sfp-sfpplus3", "address": "198.51.100.103/31"}],
        "bridge_ports": [], "neighbors": NEIGHBORS,
        "ospf_instances": [{"name": "core", "router-id": "192.0.2.1"}], "ospf_neighbors": [ospf_neighbor("192.0.2.10")],
        "bgp_sessions": [], "bgp_connections": [], "dhcp_servers": [], "pools": [], "dhcp_relays": [],
        "netwatch": [], "zerotier": [], "health": [],
        "tracking": {"total-entries": "27142", "max-entries": "4012032"}, "model": "CCR2004-1G-12S+2XS",
    }
    summary = build_summary(data, datetime(2026, 11, 11, tzinfo=timezone.utc))
    assert summary.success and summary.model == "CCR2004-1G-12S+2XS" and summary.route_count == 4
    assert summary.uplinks[0].interface == "sfp-sfpplus3" and summary.uplinks[0].link_rate == "10Gbps"
    assert (summary.connections, summary.connections_max) == (27142, 4012032)
    assert summary.ospf.neighbors_full == 1 and summary.bgp == [] and summary.management_vpn is None
