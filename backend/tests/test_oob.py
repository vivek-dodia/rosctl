"""Out-of-band (LTE) devices: usage accounting and the summary builders."""
from datetime import date, datetime, timezone

import pytest

from app.api.oob import (
    build_default_routes,
    build_modem,
    build_tunnels,
    parse_duration,
    summarize_usage,
)
from app.core.oob_usage import counter_delta, metered_interfaces, month_start, project_month_total

GB = 1024 ** 3
MB = 1024 ** 2


# -- counters -----------------------------------------------------------------

def test_counter_delta_counts_growth():
    assert counter_delta(1_000, 1_500) == 500
    assert counter_delta(1_000, 1_000) == 0


def test_first_sample_is_only_a_baseline():
    # Traffic from before rosctl was watching belongs to no known day
    assert counter_delta(None, 9 * GB) == 0


def test_counter_reset_counts_the_new_value_in_full():
    # Router rebooted: the counter restarted from zero and has reached 40 MB since
    assert counter_delta(5 * GB, 40 * MB) == 40 * MB
    assert counter_delta(5 * GB, 0) == 0


def test_metered_interfaces_picks_lte_and_wireguard_only():
    rows = [
        {"name": "ether1", "type": "ether", "rx-byte": "999", "tx-byte": "999", "running": "true"},
        {"name": "lte1", "type": "lte", "rx-byte": "1200", "tx-byte": "300", "running": "true", "disabled": "false"},
        {"name": "wg-mgmt", "type": "wg", "rx-byte": "50", "tx-byte": "70", "running": "false"},
        {"name": "bridge", "type": "bridge"},
        {"type": "lte"},                                   # no name
        {"name": "lte2", "type": "lte", "rx-byte": "", "tx-byte": None},
    ]
    found = metered_interfaces(rows)
    assert [(i["name"], i["kind"], i["rx"], i["tx"], i["running"]) for i in found] == [
        ("lte1", "lte", 1200, 300, True),
        ("wg-mgmt", "wireguard", 50, 70, False),
        ("lte2", "lte", 0, 0, False),
    ]


def test_month_start():
    assert month_start(date(2026, 11, 10)) == date(2026, 11, 1)


# -- projection ---------------------------------------------------------------

def test_projection_extends_the_rate_to_month_end():
    now = datetime(2026, 11, 11, 0, 0, tzinfo=timezone.utc)   # 10 of 30 days gone
    assert project_month_total(1 * GB, now) == 3 * GB


def test_projection_uses_only_the_observed_part_of_the_month():
    # Collection started on the 9th: 1 GB in 2 days is 0.5 GB/day for the remaining 20 days
    now = datetime(2026, 11, 11, 0, 0, tzinfo=timezone.utc)
    since = datetime(2026, 11, 9, 0, 0, tzinfo=timezone.utc)
    assert project_month_total(1 * GB, now, since) == 11 * GB


def test_projection_waits_for_six_hours_of_data():
    now = datetime(2026, 11, 1, 5, 0, tzinfo=timezone.utc)
    assert project_month_total(50 * MB, now) is None
    since = datetime(2026, 11, 10, 20, 0, tzinfo=timezone.utc)
    assert project_month_total(50 * MB, datetime(2026, 11, 11, 0, 0, tzinfo=timezone.utc), since) is None


def test_projection_ignores_a_start_before_this_month():
    now = datetime(2026, 11, 11, 0, 0, tzinfo=timezone.utc)
    assert project_month_total(1 * GB, now, datetime(2026, 9, 1, tzinfo=timezone.utc)) == 3 * GB


# -- parsing ------------------------------------------------------------------

@pytest.mark.parametrize("text, seconds", [
    ("45s", 45), ("1m23s", 83), ("3h12m", 11520), ("1w2d3h4m5s", 788645),
    ("2m5s310ms", 125), ("00:01:23", 83), ("26:00:00", 93600),
    (None, None), ("", None), ("never", None), ("12", None), ("5m garbage", None),
])
def test_parse_duration(text, seconds):
    assert parse_duration(text) == seconds


# -- builders -----------------------------------------------------------------

MONITOR = {
    "status": "connected", "registration-status": "registered", "current-operator": "Example Mobile",
    "access-technology": "LTE", "primary-band": "B4@20Mhz earfcn: 2175 phy-cellid: 311",
    "rssi": "-67", "rsrp": "-98", "rsrq": "-11.5", "sinr": "9", "cqi": "10",
    "current-cellid": "12345678", "enb-id": "48225", "lac": "4101", "session-uptime": "3d4h",
    "imei": "350000000000001", "imsi": "310000000000001", "uicc": "8901000000000000001",
    "manufacturer": "MikroTik", "model": "R11e-LTE6", "revision": "020",
}


def test_build_modem_maps_monitor_fields_and_hides_the_imsi():
    counters = {"lte1": {"rx": 1200, "tx": 300, "running": True}}
    modem = build_modem({"name": "lte1", "disabled": "false"}, MONITOR, counters, "100.64.1.2/32", "internet")
    assert modem.monitor_available and modem.running
    assert (modem.status, modem.registration_status, modem.operator) == ("connected", "registered", "Example Mobile")
    assert (modem.rssi, modem.rsrp, modem.rsrq, modem.sinr, modem.cqi) == (-67, -98, -11.5, 9, 10)
    assert (modem.apn, modem.ip_address, modem.rx_bytes, modem.tx_bytes) == ("internet", "100.64.1.2/32", 1200, 300)
    assert modem.iccid == "8901000000000000001" and modem.imei == "350000000000001"
    assert "310000000000001" not in modem.model_dump_json()


def test_build_modem_without_monitor_data():
    modem = build_modem({"name": "lte1", "running": "false"}, {}, {}, None, None)
    assert not modem.monitor_available and not modem.running
    assert modem.rsrp is None and modem.status is None and modem.rx_bytes == 0


def test_build_tunnels_groups_peers_and_never_returns_keys():
    wg = [{"name": "wg-mgmt", "listen-port": "13231", "running": "true",
           "private-key": "PRIVATE-KEY-MATERIAL", "public-key": "PUBLIC-KEY-MATERIAL"}]
    peers = [
        {"interface": "wg-mgmt", "name": "core", "public-key": "PEER-PUBLIC", "preshared-key": "PRESHARED-SECRET",
         "current-endpoint-address": "198.51.100.7", "current-endpoint-port": "51820",
         "allowed-address": "10.255.0.0/24", "last-handshake": "1m5s", "rx": "5000", "tx": "7000"},
        {"interface": "wg-mgmt", "comment": "backup", "endpoint-address": "vpn.example.net", "endpoint-port": "0",
         "last-handshake": "", "rx": "0", "tx": "0"},
        {"interface": "wg-other", "name": "stray"},
    ]
    tunnels = build_tunnels(wg, peers, {"wg-mgmt": {"rx": 9, "tx": 8, "running": True}}, {"wg-mgmt": "10.255.0.9/24"})
    assert len(tunnels) == 1
    tunnel = tunnels[0]
    assert (tunnel.name, tunnel.listen_port, tunnel.ip_address, tunnel.rx_bytes) == ("wg-mgmt", 13231, "10.255.0.9/24", 9)
    assert [(p.name, p.endpoint, p.last_handshake_seconds) for p in tunnel.peers] == [
        ("core", "198.51.100.7:51820", 65), ("backup", "vpn.example.net", None),
    ]
    dumped = tunnel.model_dump_json()
    for secret in ("PRIVATE-KEY-MATERIAL", "PUBLIC-KEY-MATERIAL", "PEER-PUBLIC", "PRESHARED-SECRET"):
        assert secret not in dumped


def test_default_routes_active_only_sorted_and_flagged_for_lte():
    rows = [
        {"dst-address": "0.0.0.0/0", "active": "true", "gateway": "lte1", "immediate-gw": "lte1", "distance": "2"},
        {"dst-address": "0.0.0.0/0", "active": "true", "gateway": "192.0.2.1", "immediate-gw": "192.0.2.1%ether1", "distance": "1"},
        {"dst-address": "0.0.0.0/0", "active": "false", "gateway": "203.0.113.1", "distance": "5"},
        {"dst-address": "10.0.0.0/8", "active": "true", "gateway": "wg-mgmt"},
    ]
    routes = build_default_routes(rows, {"lte1"})
    assert [(r.interface, r.distance, r.via_lte) for r in routes] == [("ether1", 1, False), ("lte1", 2, True)]


# -- month usage --------------------------------------------------------------

NOW = datetime(2026, 11, 11, 0, 0, tzinfo=timezone.utc)


def test_summarize_usage_totals_per_interface_with_lte_first():
    rows = [
        ("wg-mgmt", "wireguard", date(2026, 11, 9), 10 * MB, 20 * MB),
        ("lte1", "lte", date(2026, 11, 9), 300 * MB, 100 * MB),
        ("lte1", "lte", date(2026, 11, 10), 500 * MB, 124 * MB),
    ]
    usage = summarize_usage(rows, None, {}, date(2026, 11, 9), NOW, NOW)
    assert usage.month == "2026-11"
    assert [i.interface for i in usage.interfaces] == ["lte1", "wg-mgmt"]
    lte = usage.interfaces[0]
    assert (lte.rx_bytes, lte.tx_bytes, lte.total_bytes) == (800 * MB, 224 * MB, 1 * GB)
    assert [d.day for d in lte.days] == [date(2026, 11, 9), date(2026, 11, 10)]
    assert usage.lte_total_bytes == 1 * GB          # WireGuard is not billed twice
    assert usage.projected_lte_bytes == 11 * GB     # 0.5 GB/day over the remaining 20 days
    assert not usage.includes_live


def test_summarize_usage_adds_traffic_since_the_last_sample():
    rows = [("lte1", "lte", date(2026, 11, 10), 100 * MB, 0)]
    live = [{"name": "lte1", "kind": "lte", "rx": 150 * MB, "tx": 5 * MB}]
    usage = summarize_usage(rows, live, {"lte1": (120 * MB, 5 * MB)}, date(2026, 11, 10), NOW, NOW)
    assert usage.includes_live
    assert usage.interfaces[0].rx_bytes == 130 * MB
    assert [(d.day, d.rx_bytes) for d in usage.interfaces[0].days] == [
        (date(2026, 11, 10), 100 * MB), (date(2026, 11, 11), 30 * MB),
    ]


def test_summarize_usage_ignores_live_counters_without_a_baseline():
    live = [{"name": "lte1", "kind": "lte", "rx": 9 * GB, "tx": 1 * GB}]
    usage = summarize_usage([], live, {}, None, None, NOW)
    assert usage.interfaces == [] and usage.lte_total_bytes == 0
    assert usage.projected_lte_bytes is None and not usage.includes_live


def test_summarize_usage_handles_a_reboot_since_the_last_sample():
    live = [{"name": "lte1", "kind": "lte", "rx": 2 * MB, "tx": 1 * MB}]
    usage = summarize_usage([], live, {"lte1": (5 * GB, 1 * GB)}, date(2026, 11, 1), NOW, NOW)
    assert usage.interfaces[0].total_bytes == 3 * MB


def test_previous_month_start_crosses_the_year():
    from datetime import date
    from app.api.oob import previous_month_start
    assert previous_month_start(date(2026, 12, 10)) == date(2026, 11, 1)
    assert previous_month_start(date(2027, 1, 31)) == date(2026, 12, 1)
    assert previous_month_start(date(2026, 3, 1)) == date(2026, 2, 1)
