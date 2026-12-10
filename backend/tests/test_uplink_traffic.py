"""Uplink traffic collector: which interface is the uplink, and the rate between two readings."""
from datetime import datetime, timedelta, timezone

from app.api.uplink_traffic import TRAFFIC_RANGES, total_bytes
from app.core.uplink_traffic import (
    MAX_GAP_SECONDS,
    compute_rates,
    fallback_uplink,
    gateway_port_from_hosts,
    needs_gateway_lookup,
    pick_default_route,
    root_port,
    route_gateway,
    route_interface,
    stp_uplink,
)

NOW = datetime(2026, 11, 10, 12, 0, tzinfo=timezone.utc)
TYPES = {"ether1": "ether", "sfp-sfpplus1": "ether", "bond1": "bonding", "bridge": "bridge", "BR-WAN": "bridge", "vlan10": "vlan"}

WAN = {"dst-address": "0.0.0.0/0", "gateway": "198.51.100.102", "immediate-gw": "198.51.100.102%sfp-sfpplus1", "distance": "1", "active": "true"}
BACKUP = {"dst-address": "0.0.0.0/0", "gateway": "10.0.69.25", "immediate-gw": "10.0.69.25%ether1", "distance": "100", "active": "false"}


def test_default_route_prefers_the_active_one():
    assert pick_default_route([BACKUP, WAN]) is WAN
    # Failover: the backup is the active route even though its distance is higher
    failed_over = [{**WAN, "active": "false"}, {**BACKUP, "active": "true"}]
    assert pick_default_route(failed_over)["gateway"] == "10.0.69.25"
    # Nothing active: lowest distance
    assert pick_default_route([{**BACKUP}, {**WAN, "active": "false"}])["gateway"] == "198.51.100.102"
    assert pick_default_route([{**WAN, "disabled": "true"}]) is None
    assert pick_default_route([{"dst-address": "192.0.2.0/24", "active": "true"}]) is None
    assert pick_default_route([]) is None


def test_route_interface_and_gateway():
    assert route_interface(WAN) == "sfp-sfpplus1"
    assert route_gateway(WAN) == "198.51.100.102"
    assert route_interface(None) is None and route_gateway(None) is None
    # A route out of an interface (PPPoE, LTE) has no next-hop address
    assert route_gateway({"gateway": "pppoe-out1", "immediate-gw": "pppoe-out1"}) is None
    assert route_gateway({"gateway": "198.51.100.1"}) == "198.51.100.1"


def test_root_port():
    ports = [
        {"interface": "ether1", "bridge": "bridge", "role": "designated-port"},
        {"interface": "sfp-sfpplus1", "bridge": "bridge", "role": "root-port"},
        {"interface": "bond1", "bridge": "BR-WAN", "role": "root-port"},
    ]
    assert root_port(ports) == "sfp-sfpplus1"
    assert root_port(ports, "BR-WAN") == "bond1"
    assert root_port(ports, "other") is None
    assert root_port([{"interface": "ether1", "bridge": "bridge", "role": "root-port", "disabled": "true"}]) is None


def test_switch_uplink_is_the_root_port():
    ports = [{"interface": "sfp-sfpplus1", "bridge": "bridge", "role": "root-port"}]
    assert stp_uplink("switch", TYPES, "vlan10", ports) == "sfp-sfpplus1"


def test_root_bridge_switch_uses_the_gateway_port():
    ports = [{"interface": "sfp-sfpplus1", "bridge": "bridge", "role": "designated-port"}]
    assert stp_uplink("switch", TYPES, "vlan10", ports) is None
    assert needs_gateway_lookup("switch", TYPES, "vlan10")
    assert fallback_uplink("switch", TYPES, "vlan10", "sfp-sfpplus1") == "sfp-sfpplus1"
    # Gateway not found: the management VLAN is not the uplink, so there is nothing to chart
    assert fallback_uplink("switch", TYPES, "vlan10", None) is None
    assert fallback_uplink("switch", TYPES, "vlan10", "gone-port") is None
    # A routed port on a switch is its own uplink
    assert not needs_gateway_lookup("switch", TYPES, "ether1")
    assert fallback_uplink("switch", TYPES, "ether1", None) == "ether1"


def test_router_uplink_follows_the_default_route():
    assert stp_uplink("router", TYPES, "sfp-sfpplus1", []) is None
    assert not needs_gateway_lookup("router", TYPES, "sfp-sfpplus1")
    assert fallback_uplink("router", TYPES, "sfp-sfpplus1", None) == "sfp-sfpplus1"
    # A VLAN uplink on a router carries exactly the WAN traffic
    assert not needs_gateway_lookup("router", TYPES, "vlan10")
    assert fallback_uplink("router", TYPES, "vlan10", None) == "vlan10"
    # Another bridge's root port is not this router's WAN
    lan_root = [{"interface": "ether1", "bridge": "bridge", "role": "root-port"}]
    assert stp_uplink("router", TYPES, "BR-WAN", lan_root) is None


def test_router_wan_bridge_resolves_to_a_port_or_stays_the_bridge():
    assert stp_uplink("router", TYPES, "BR-WAN", [{"interface": "bond1", "bridge": "BR-WAN", "role": "root-port"}]) == "bond1"
    assert needs_gateway_lookup("router", TYPES, "BR-WAN")
    assert fallback_uplink("router", TYPES, "BR-WAN", "sfp-sfpplus1") == "sfp-sfpplus1"
    assert fallback_uplink("router", TYPES, "BR-WAN", None) == "BR-WAN"
    assert fallback_uplink("router", TYPES, None, None) is None
    assert fallback_uplink("router", TYPES, "removed", None) is None


def test_gateway_port_from_hosts():
    hosts = [
        {"mac-address": "02:AA:00:00:00:01", "on-interface": "bridge", "local": "true"},
        {"mac-address": "02:AA:00:00:00:01", "on-interface": "bond1", "interface": "sfp-sfpplus1", "local": "false"},
    ]
    assert gateway_port_from_hosts(hosts) == "bond1"
    assert gateway_port_from_hosts([{"interface": "ether1"}]) == "ether1"
    assert gateway_port_from_hosts([]) is None


def test_rates_between_two_readings():
    previous = ("sfp-sfpplus1", 1_000_000, 500_000, NOW - timedelta(seconds=300))
    # 37.5 MB in and 3.75 MB out over five minutes
    assert compute_rates(previous, "sfp-sfpplus1", 38_500_000, 4_250_000, NOW) == (1_000_000, 100_000, 300)


def test_no_rate_without_a_comparable_reading():
    at = NOW - timedelta(seconds=300)
    nothing = (None, None, None)
    assert compute_rates(None, "ether1", 10, 10, NOW) == nothing
    assert compute_rates(("ether1", 100, 100, at), "ether2", 200, 200, NOW) == nothing          # failed over
    assert compute_rates(("ether1", 100, 100, at), "ether1", 50, 200, NOW) == nothing           # rebooted
    assert compute_rates(("ether1", 100, 100, at), "ether1", 200, 50, NOW) == nothing
    assert compute_rates(("ether1", 100, 100, NOW), "ether1", 200, 200, NOW) == nothing         # no time passed
    stale = NOW - timedelta(seconds=MAX_GAP_SECONDS + 1)
    assert compute_rates(("ether1", 100, 100, stale), "ether1", 200, 200, NOW) == nothing       # was offline
    assert compute_rates(("ether1", 100, 100, at), "ether1", 100, 100, NOW) == (0, 0, 300)      # idle link


def test_ranges_stay_chartable_and_totals_convert():
    for window, step in TRAFFIC_RANGES.values():
        assert window // step <= 360
    assert total_bytes(8_000_000 * 300) == 300_000_000
    assert total_bytes(None) == 0


class TestFleetStatsHelpers:
    """Pure pieces of the dashboard's router / switch figures (api.uplink_traffic)."""

    def test_majority_kind(self):
        from app.api.uplink_traffic import majority_kind
        assert majority_kind(["switch", "switch", "router"]) == "switch"
        assert majority_kind(["router", "router", "switch"]) == "router"
        assert majority_kind(["router", "switch"]) == "switch"
        assert majority_kind(["router"]) == "router"
        assert majority_kind([]) is None
        assert majority_kind([None, "ap"]) is None

    def test_relay_macs_normalises_every_mac_of_a_device(self):
        from types import SimpleNamespace
        from app.api.uplink_traffic import relay_macs
        devices = [
            SimpleNamespace(mac_address="02:00:00:aa:bb:cc", interface_macs=["02-00-00-AA-BB-CD", "junk", None]),
            SimpleNamespace(mac_address=None, interface_macs=None),
        ]
        assert relay_macs(devices) == {"02:00:00:AA:BB:CC", "02:00:00:AA:BB:CD"}
