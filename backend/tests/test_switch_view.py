"""Switch Simple view builders, fed with rows shaped like the ones real CRS switches return."""
from datetime import datetime, timezone

from app.api.switch import (
    MAX_HOSTS_PER_PORT,
    attach_connections,
    build_health,
    build_poe,
    build_ports,
    build_sfp,
    hosts_by_port,
    format_rate,
    max_advertised_mbps,
    merge_qsfp_lanes,
    neighbors_by_port,
    port_issues,
    port_kind,
    primary_interface,
    rate_to_mbps,
    summarize,
    vlan_membership,
)
from app.schemas.switch import PortPoe, PortSfp, SwitchPort

GIG = "10M-baseT-half,10M-baseT-full,100M-baseT-half,100M-baseT-full,1G-baseT-half,1G-baseT-full"
SFPP = GIG + ",1G-baseX,2.5G-baseT,2.5G-baseX,5G-baseT,10G-baseT,10G-baseSR-LR,10G-baseCR"


def test_rate_parsing():
    assert rate_to_mbps("1Gbps") == 1000
    assert rate_to_mbps("100Mbps") == 100
    assert rate_to_mbps("2.5Gbps") == 2500
    assert rate_to_mbps("10Gbps") == 10000
    assert rate_to_mbps(None) is None and rate_to_mbps("") is None and rate_to_mbps("fast") is None


def test_max_advertised():
    assert max_advertised_mbps(GIG) == 1000
    assert max_advertised_mbps(SFPP) == 10000
    assert max_advertised_mbps("10M-baseT-half,100M-baseT-full") == 100
    assert max_advertised_mbps("") is None and max_advertised_mbps(None) is None


def test_port_kind_from_factory_names():
    assert port_kind("ether5") == ("rj45", 5)
    assert port_kind("ether24") == ("rj45", 24)
    assert port_kind("sfp-sfpplus1") == ("sfp+", 1)
    assert port_kind("sfp9") == ("sfp", 9)
    assert port_kind("sfp28-2") == ("sfp28", 2)
    assert port_kind("qsfpplus1-1") == ("qsfp", 1)
    assert port_kind("combo1") == ("combo", 1)
    assert port_kind("mystery") == ("other", None)


def test_primary_interface():
    assert primary_interface("sfp-sfpplus1,bridge") == "sfp-sfpplus1"
    assert primary_interface("vlan10") == "vlan10"
    assert primary_interface("") is None and primary_interface(None) is None


def test_build_sfp_reads_diagnostics_and_ignores_copper_ports():
    assert build_sfp({"name": "ether1", "status": "link-ok", "rate": "1Gbps"}) is None
    sfp = build_sfp({
        "sfp-module-present": "true", "sfp-rx-loss": "false", "sfp-tx-fault": "false",
        "sfp-vendor-name": "6COM", "sfp-vendor-part-number": "6C-SFP+-LR", "sfp-vendor-serial": "ABC123",
        "sfp-wavelength": "1310", "sfp-temperature": "42", "sfp-tx-power": "-2.085", "sfp-rx-power": "-3.347",
    })
    assert sfp.present and sfp.vendor == "6COM" and sfp.part_number == "6C-SFP+-LR"
    assert (sfp.wavelength_nm, sfp.temperature_c, sfp.tx_power_dbm, sfp.rx_power_dbm) == (1310, 42.0, -2.085, -3.347)
    assert sfp.rx_loss is False and sfp.tx_fault is False
    # A module without digital diagnostics reports no power levels
    bare = build_sfp({"sfp-module-present": "true", "sfp-vendor-part-number": "GLC-SX-MMD", "sfp-wavelength": "850"})
    assert bare.present and bare.rx_power_dbm is None and bare.wavelength_nm == 850
    assert build_sfp({"sfp-module-present": "false"}).present is False


def test_build_poe():
    assert build_poe(None, None) is None
    waiting = build_poe({"poe-out": "auto-on"}, {"poe-out": "auto-on", "poe-out-status": "waiting-for-load"})
    assert (waiting.mode, waiting.status, waiting.watts) == ("auto-on", "waiting-for-load", None)
    on = build_poe({"poe-out": "auto-on"}, {
        "poe-out": "auto-on", "poe-out-status": "powered-on", "poe-out-voltage": "28.3",
        "poe-out-current": "199", "poe-out-power": "5.6",
    })
    assert (on.status, on.watts, on.voltage, on.current_ma) == ("powered-on", 5.6, 28.3, 199)


def test_vlan_membership():
    tagged, untagged = vlan_membership([
        {"vlan-ids": "10", "tagged": "bridge,sfp-sfpplus1,sfp-sfpplus2", "untagged": ""},
        {"vlan-ids": "30", "tagged": "bridge,sfp-sfpplus1", "untagged": "ether24"},
        {"vlan-ids": "1002", "tagged": "sfp-sfpplus1", "untagged": "ether1,ether2"},
        {"vlan-ids": "99", "tagged": "sfp-sfpplus1", "disabled": "true"},
    ])
    assert tagged["sfp-sfpplus1"] == [10, 30, 1002]
    assert tagged["sfp-sfpplus2"] == [10]
    assert untagged["ether24"] == [30] and untagged["ether1"] == [1002]
    assert "ether1" not in tagged


def test_hosts_by_port_skips_the_switch_itself():
    rows = [
        {"mac-address": "02:AA:00:00:F6:06", "on-interface": "bridge", "local": "true"},
        {"mac-address": "02:AA:00:00:F6:08", "on-interface": "ether3", "local": "true"},
        {"mac-address": "02:00:00:00:00:0a", "on-interface": "ether3", "local": "false"},
        {"mac-address": "02:00:00:00:00:0A", "on-interface": "ether3", "local": "false"},   # duplicate (other VLAN)
        {"mac-address": "02:00:00:00:00:0b", "on-interface": "ether3", "local": "false"},
        {"mac-address": "02:00:00:00:00:0c", "on-interface": "ether5", "local": "false", "invalid": "true"},
    ]
    assert hosts_by_port(rows) == {"ether3": ["02:00:00:00:00:0A", "02:00:00:00:00:0B"]}


NEIGHBORS = [
    {"interface": "sfp-sfpplus1,bridge", "mac-address": "02:AA:00:00:00:01", "identity": "site.SW01",
     "version": "7.21.3 (stable) 2026-02-12 13:10:04", "board": "CRS326-24G-2S+",
     "interface-name": "bridge/sfp-sfpplus2", "discovered-by": "lldp"},
    {"interface": "sfp-sfpplus1,bridge", "mac-address": "02:AA:00:00:00:01", "identity": "site.SW01",
     "interface-name": "bridge", "discovered-by": "cdp,mndp"},
    {"interface": "vlan10", "mac-address": "02:AA:00:00:00:09", "identity": "site.RFSW01", "discovered-by": "cdp,mndp"},
    {"interface": "ether7", "mac-address": "02:AA:00:00:00:07", "identity": "site.AP07", "board": "cAP ax",
     "interface-name": "ether1", "discovered-by": "cdp,mndp"},
    {"interface": "ether7", "mac-address": "02:AA:00:00:00:07", "identity": "site.AP07", "board": "cAP ax",
     "interface-name": "bridge/ether1", "discovered-by": "lldp"},
]


def test_neighbors_one_per_physical_port_preferring_lldp():
    found = neighbors_by_port(NEIGHBORS, {"sfp-sfpplus1", "ether7"})
    assert set(found) == {"sfp-sfpplus1", "ether7"}      # the one seen only on vlan10 is not pinned to a port
    uplink = found["sfp-sfpplus1"]
    assert (uplink.identity, uplink.remote_port, uplink.version, uplink.discovered_by) == (
        "site.SW01", "sfp-sfpplus2", "7.21.3", "lldp")
    assert found["ether7"].remote_port == "ether1" and found["ether7"].discovered_by == "lldp"


def make_inputs():
    interfaces = [
        {"name": "ether1", "type": "ether", "running": "true", "disabled": "false", "link-downs": "0",
         "rx-byte": "63905202", "tx-byte": "253538500", "last-link-up-time": "2026-10-29 11:59:27"},
        {"name": "ether2", "type": "ether", "running": "false", "disabled": "false", "link-downs": "3", "comment": "spare"},
        {"name": "ether10", "type": "ether", "running": "true", "disabled": "false", "link-downs": "14"},
        {"name": "sfp-sfpplus1", "type": "ether", "running": "true", "disabled": "false", "link-downs": "1"},
        {"name": "bridge", "type": "bridge", "running": "true"},
    ]
    ethernet = [
        {"name": "sfp-sfpplus1", "default-name": "sfp-sfpplus1", "rx-fcs-error": "0"},
        {"name": "ether10", "default-name": "ether10", "advertise": GIG, "rx-fcs-error": "7", "rx-fragment": "2"},
        {"name": "ether2", "default-name": "ether2", "advertise": GIG, "rx-fcs-error": "0"},
        {"name": "ether1", "default-name": "ether1", "advertise": GIG, "rx-fcs-error": "0"},
    ]
    monitors = {
        "ether1": {"name": "ether1", "status": "link-ok", "rate": "1Gbps", "full-duplex": "true", "supported": GIG},
        "ether2": {"name": "ether2", "status": "no-link", "supported": GIG},
        "ether10": {"name": "ether10", "status": "link-ok", "rate": "100Mbps", "full-duplex": "true", "supported": GIG},
        "sfp-sfpplus1": {"name": "sfp-sfpplus1", "status": "link-ok", "rate": "10Gbps", "full-duplex": "true",
                         "supported": SFPP, "sfp-module-present": "true", "sfp-rx-power": "-3.3", "sfp-tx-power": "-2.1",
                         "sfp-rx-loss": "false", "sfp-tx-fault": "false"},
    }
    bridge_ports = [
        {"interface": "ether1", "pvid": "1002", "role": "designated-port"},
        {"interface": "ether2", "pvid": "1002"},
        {"interface": "ether10", "pvid": "30", "role": "designated-port"},
        {"interface": "sfp-sfpplus1", "pvid": "1", "role": "root-port"},
    ]
    vlans = [
        {"vlan-ids": "10", "tagged": "bridge,sfp-sfpplus1"},
        {"vlan-ids": "1002", "tagged": "bridge,sfp-sfpplus1", "untagged": "ether1,ether2"},
    ]
    return interfaces, ethernet, monitors, bridge_ports, vlans


def test_build_ports_orders_copper_then_optics_and_maps_fields():
    interfaces, ethernet, monitors, bridge_ports, vlans = make_inputs()
    ports = build_ports(interfaces, ethernet, monitors, {}, {}, bridge_ports, vlans)
    assert [p.name for p in ports] == ["ether1", "ether2", "ether10", "sfp-sfpplus1"]
    e1, e2, e10, sfp = ports
    assert (e1.kind, e1.number, e1.running, e1.rate, e1.rate_mbps, e1.max_rate_mbps) == ("rj45", 1, True, "1Gbps", 1000, 1000)
    assert (e1.mode, e1.pvid, e1.tagged_vlans, e1.is_uplink) == ("access", 1002, [], False)
    assert e1.rx_bytes == 63905202 and e1.last_link_up == "2026-10-29 11:59:27"
    assert (e2.running, e2.comment, e2.status, e2.link_downs) == (False, "spare", "no-link", 3)
    assert e10.rx_errors == 9
    assert (sfp.kind, sfp.mode, sfp.tagged_vlans, sfp.is_uplink, sfp.stp_role) == ("sfp+", "trunk", [10, 1002], True, "root-port")
    assert sfp.sfp is not None and sfp.sfp.rx_power_dbm == -3.3
    assert all(p.poe is None for p in ports)          # this model has no PoE


def test_build_ports_adds_poe_only_where_the_port_has_it():
    interfaces, ethernet, monitors, bridge_ports, vlans = make_inputs()
    poe_config = {"ether1": {"name": "ether1", "poe-out": "auto-on"}, "ether2": {"name": "ether2", "poe-out": "auto-on"}}
    poe_monitor = {
        "ether1": {"name": "ether1", "poe-out": "auto-on", "poe-out-status": "powered-on", "poe-out-power": "5.6",
                   "poe-out-voltage": "28.3", "poe-out-current": "199"},
        "ether2": {"name": "ether2", "poe-out": "auto-on", "poe-out-status": "waiting-for-load"},
    }
    ports = {p.name: p for p in build_ports(interfaces, ethernet, monitors, poe_config, poe_monitor, bridge_ports, vlans)}
    assert ports["ether1"].poe.status == "powered-on" and ports["ether1"].poe.watts == 5.6
    assert ports["ether2"].poe.status == "waiting-for-load"
    assert ports["sfp-sfpplus1"].poe is None and ports["ether10"].poe is None


def port(**extra) -> SwitchPort:
    base = dict(name="ether1", kind="rj45", number=1, running=True, rate="1Gbps", rate_mbps=1000, max_rate_mbps=1000, full_duplex=True)
    base.update(extra)
    return SwitchPort(**base)


def test_port_issues():
    assert port_issues(port()) == []
    assert port_issues(port(running=False, rate=None, rate_mbps=None)) == []       # an unused port is not a problem
    # 100 Mbps on a gigabit port is shown as "slow" (orange), not as a fault
    assert port_issues(port(rate="100Mbps", rate_mbps=100)) == []
    assert port_issues(port(full_duplex=False)) == ["Running half duplex"]
    assert port_issues(port(rx_errors=7)) == ["7 receive errors since boot"]
    assert port_issues(port(link_downs=9)) == [] and "14 times" in port_issues(port(link_downs=14))[0]
    assert port_issues(port(poe=PortPoe(status="short-circuit"))) == ["PoE fault: short-circuit"]
    assert port_issues(port(poe=PortPoe(status="powered-on"))) == []
    assert port_issues(port(poe=PortPoe(status="waiting-for-load"))) == []
    # An optic linked at 1G in a 10G cage is normal, not "negotiated down"
    optic = port(kind="sfp+", rate="1Gbps", rate_mbps=1000, max_rate_mbps=10000, sfp=PortSfp(present=True, rx_loss=False))
    assert port_issues(optic) == []
    dark = port(kind="sfp+", running=False, sfp=PortSfp(present=True, rx_loss=True, tx_fault=True))
    assert port_issues(dark) == ["Optic reports a transmit fault", "Optic receives no light"]


def test_attach_connections_names_hosts_and_links_managed_devices():
    interfaces, ethernet, monitors, bridge_ports, vlans = make_inputs()
    ports = build_ports(interfaces, ethernet, monitors, {}, {}, bridge_ports, vlans)
    many = [f"02:00:00:00:01:{i:02X}" for i in range(12)]
    hosts = {"ether1": ["02:00:00:00:00:AA", "02:00:00:00:00:BB", "02:00:00:00:00:CC"], "sfp-sfpplus1": many}
    neighbors = neighbors_by_port(NEIGHBORS, {p.name for p in ports})
    devices_by_mac = {"02:00:00:00:00:BB": (22, "site.AP02", "access point")}
    devices_by_identity = {"site.sw01": (7, "site.SW01", "Access Switch")}
    leases = {"02:00:00:00:00:CC": (901, "living-room-tv", "100.64.1.20"), "02:00:00:00:00:BB": (902, "ap02", "10.44.2.41")}
    attach_connections(ports, hosts, neighbors, devices_by_mac, devices_by_identity, leases)
    by_name = {p.name: p for p in ports}

    e1 = by_name["ether1"]
    assert e1.hosts_count == 3
    # Managed device first, then named leases, then bare MACs
    assert [(h.device_name, h.hostname) for h in e1.hosts] == [("site.AP02", "ap02"), (None, "living-room-tv"), (None, None)]
    assert e1.hosts[0].device_id == 22 and e1.hosts[0].device_role == "access point" and e1.hosts[1].ip_address == "100.64.1.20"

    uplink = by_name["sfp-sfpplus1"]
    assert uplink.hosts_count == 12 and len(uplink.hosts) == MAX_HOSTS_PER_PORT
    assert (uplink.neighbor.identity, uplink.neighbor.device_id, uplink.neighbor.device_name) == ("site.SW01", 7, "site.SW01")
    assert by_name["ether10"].issues == ["9 receive errors since boot", "Link dropped 14 times since boot"]
    assert by_name["ether2"].hosts_count == 0


def test_summarize_counts_edge_hosts_and_poe():
    interfaces, ethernet, monitors, bridge_ports, vlans = make_inputs()
    poe_config = {"ether1": {"name": "ether1"}, "ether2": {"name": "ether2"}}
    poe_monitor = {"ether1": {"poe-out-status": "powered-on", "poe-out-power": "5.6"},
                   "ether2": {"poe-out-status": "powered-on", "poe-out-power": "12.25"}}
    ports = build_ports(interfaces, ethernet, monitors, poe_config, poe_monitor, bridge_ports, vlans)
    attach_connections(ports, {"ether1": ["02:00:00:00:00:AA"], "sfp-sfpplus1": ["02:00:00:00:00:01", "02:00:00:00:00:02"]},
                       {}, {}, {}, {})
    now = datetime(2026, 11, 11, tzinfo=timezone.utc)
    summary = summarize(ports, "CRS112-8P-4S", [{"name": "temperature", "value": "37"}], now)
    assert (summary.ports_up, summary.ports_total) == (3, 4)
    assert summary.hosts_total == 1            # MACs behind the uplink are not this switch's clients
    assert summary.uplinks == ["sfp-sfpplus1"]
    assert (summary.has_poe, summary.poe_watts, summary.poe_ports_powered) == (True, 17.9, 2)


def test_summarize_without_poe():
    interfaces, ethernet, monitors, bridge_ports, vlans = make_inputs()
    ports = build_ports(interfaces, ethernet, monitors, {}, {}, bridge_ports, vlans)
    summary = summarize(ports, "CRS326-24G-2S+", [], datetime(2026, 11, 11, tzinfo=timezone.utc))
    assert summary.has_poe is False and summary.poe_watts is None and summary.poe_ports_powered == 0


def test_build_health():
    health = build_health([
        {"name": "temperature", "value": "37", "type": "C"},
        {"name": "psu1-voltage", "value": "28.5", "type": "V"},
        {"name": "psu2-voltage", "value": "0", "type": "V"},
        {"name": "fan1-speed", "value": "4200"},
        {"name": "weird", "value": "n/a"},
    ])
    assert health.temperature_c == 37.0
    assert health.psu_voltages == {"psu1": 28.5, "psu2": 0.0}
    assert health.fans == {"fan1": 4200}
    assert build_health([{"name": "cpu-temperature", "value": "64"}]).temperature_c == 64.0


def test_format_rate():
    assert format_rate(40000) == "40Gbps"
    assert format_rate(10000) == "10Gbps"
    assert format_rate(2500) == "2.5Gbps"
    assert format_rate(100) == "100Mbps"
    assert format_rate(None) is None and format_rate(0) is None


def lane(cage: int, n: int, **extra) -> SwitchPort:
    name = f"qsfpplus{cage}-{n}"
    base = dict(name=name, default_name=name, kind="qsfp", number=cage, max_rate_mbps=10000)
    base.update(extra)
    return SwitchPort(**base)


def test_qsfp_lanes_collapse_into_one_port_per_cage():
    up = dict(running=True, status="link-ok", rate="10Gbps", rate_mbps=10000, rx_bytes=100, tx_bytes=10)
    ports = [
        port(name="ether48", number=48),
        lane(1, 1, **up, is_uplink=True, stp_role="root-port", comment="to core"), lane(1, 2, **up), lane(1, 3, **up), lane(1, 4, **up, rx_errors=3),
        lane(2, 1), lane(2, 2), lane(2, 3), lane(2, 4),
        SwitchPort(name="sfp-sfpplus1", default_name="sfp-sfpplus1", kind="sfp+", number=1),
    ]
    merged = {p.name: p for p in merge_qsfp_lanes(ports)}
    assert set(merged) == {"ether48", "qsfpplus1", "qsfpplus2", "sfp-sfpplus1"}      # 10 interfaces, 4 ports
    q1, q2 = merged["qsfpplus1"], merged["qsfpplus2"]
    assert q1.lanes == ["qsfpplus1-1", "qsfpplus1-2", "qsfpplus1-3", "qsfpplus1-4"]
    assert (q1.running, q1.rate, q1.rate_mbps, q1.max_rate_mbps, q1.number) == (True, "40Gbps", 40000, 40000, 1)
    assert (q1.rx_bytes, q1.tx_bytes, q1.rx_errors, q1.is_uplink, q1.comment) == (400, 40, 3, True, "to core")
    assert (q2.running, q2.rate, q2.number) == (False, None, 2)
    assert merged["ether48"].lanes == [] and merged["sfp-sfpplus1"].lanes == []


def test_qsfp_cage_with_one_lane_up_reports_that_lane():
    merged = merge_qsfp_lanes([lane(1, 1), lane(1, 2, running=True, rate="10Gbps", rate_mbps=10000), lane(1, 3), lane(1, 4)])
    assert len(merged) == 1 and (merged[0].running, merged[0].rate) == (True, "10Gbps")


def test_merged_cage_collects_hosts_and_neighbour_from_its_lanes():
    ports = merge_qsfp_lanes([lane(1, 1, running=True), lane(1, 2, running=True), lane(1, 3), lane(1, 4)])
    hosts = {"qsfpplus1-1": ["02:00:00:00:00:01", "02:00:00:00:00:02"], "qsfpplus1-2": ["02:00:00:00:00:02", "02:00:00:00:00:03"]}
    neighbors = neighbors_by_port(
        [{"interface": "qsfpplus1-1,bridge", "identity": "site.CORE", "mac-address": "02:AA:00:00:00:09", "discovered-by": "lldp"}],
        {"qsfpplus1", "qsfpplus1-1", "qsfpplus1-2"},
    )
    attach_connections(ports, hosts, neighbors, {}, {}, {})
    assert ports[0].hosts_count == 3                      # the MAC seen on two lanes counts once
    assert ports[0].neighbor.identity == "site.CORE"
