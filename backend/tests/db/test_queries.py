"""Search, fleet figures and site pages against real PostgreSQL (see conftest for the data)."""
import pytest

from app.api.kea import _leases, list_kea_relays
from app.api.oob import get_oob_fleet_usage
from app.api.search import global_search
from app.api.sites import get_site_overview, list_sites
from app.api.uplink_traffic import get_poe_fleet_stats, get_uplink_fleet_stats

ESSEX = ["100.64.36.210", "100.64.36.227", "100.64.36.233", "100.64.37.75"]
NYCHA = ["10.0.2.41", "10.0.2.77"]
OLT02 = ["100.64.36.227", "100.64.36.233"]


def lease_ips(run, search, **kwargs):
    result = run(lambda db: _leases(db, None, 0, 50, search, None, kwargs.pop("include_inactive", False), **kwargs))
    return sorted(lease.ip_address for lease in result.leases)


class TestLeaseSearch:
    def test_no_search_lists_every_active_lease(self, run):
        assert lease_ips(run, "") == sorted(ESSEX + NYCHA + ["192.168.9.9"])
        assert "10.0.2.99" in lease_ips(run, "", include_inactive=True)

    @pytest.mark.parametrize("query", ["a225", "A225", "a2:25", "A2-25-4A", "a225.4a04", "A2:25:4A:04:B0:C4"])
    def test_mac_in_any_notation(self, run, query):
        assert lease_ips(run, query) == ["100.64.36.210"]

    def test_mac_inside_option_82(self, run):
        assert lease_ips(run, "f0a7") == ["100.64.36.210", "100.64.36.233"]            # ONU MACs, dashed in the circuit-id
        assert lease_ips(run, "5c:e9:31:c6:74") == ["100.64.36.227", "100.64.36.233", "100.64.37.75"]  # relay MAC
        assert lease_ips(run, "aabb") == NYCHA                                             # relay MAC as ASCII

    def test_ip_fragment_and_cidr(self, run):
        assert lease_ips(run, "100.64.36.2") == ["100.64.36.210", "100.64.36.227", "100.64.36.233"]
        assert lease_ips(run, "100.64.36.0/24") == ["100.64.36.210", "100.64.36.227", "100.64.36.233"]
        assert lease_ips(run, "10.0.2.0/24") == NYCHA

    def test_pon_onu_and_vlan_keywords(self, run):
        assert lease_ips(run, "pon 3") == OLT02
        assert lease_ips(run, "pon 3 onu 7") == ["100.64.36.233"]
        assert lease_ips(run, "onu 10") == ["100.64.36.210"]
        assert lease_ips(run, "pon:4") == ["100.64.37.75"]
        assert lease_ips(run, "vlan 50") == NYCHA                      # the prefix's VLAN
        assert lease_ips(run, "vlan 1055") == sorted(ESSEX + ["10.0.2.77"])  # prefix VLAN, and ether3:1055

    def test_relay_names_ports_and_serials(self, run):
        assert lease_ips(run, "OLT02") == OLT02
        assert lease_ips(run, "TPLG-5F2014D6") == ["100.64.37.75"]
        assert lease_ips(run, "sfp-sfpplus2") == ["10.0.2.41"]
        assert lease_ips(run, "SW01") == NYCHA                         # the switch whose MAC is the remote-id
        assert lease_ips(run, "02:00:00:aa:bb:cc ether3 vlan 1055") == ["10.0.2.77"]   # what clicking a port searches

    def test_prefix_site_and_hostname(self, run):
        assert lease_ips(run, "Essex") == ESSEX
        assert lease_ips(run, "essex deco") == ["100.64.36.227"]
        assert lease_ips(run, "vlanAP") == NYCHA
        assert lease_ips(run, "orphan") == ["192.168.9.9"]

    def test_wildcards_are_literal_and_misses_are_empty(self, run):
        assert lease_ips(run, "50%") == []
        assert lease_ips(run, "_") == []
        assert lease_ips(run, "nomatch") == []

    def test_search_within_one_prefix(self, run):
        async def nycha_only(db):
            from sqlalchemy import select
            from app.models import KeaPrefix
            prefix_id = (await db.execute(select(KeaPrefix.id).where(KeaPrefix.site_name == "NYCHA"))).scalar_one()
            return await _leases(db, [prefix_id], 0, 50, "0", None, False)
        assert sorted(lease.ip_address for lease in run(nycha_only).leases) == NYCHA


class TestLeaseSort:
    def order(self, run, sort, direction="asc"):
        return [lease.ip_address for lease in run(lambda db: _leases(db, None, 0, 50, None, None, False, sort=sort, order=direction)).leases]

    def test_ip_sorts_numerically(self, run):
        ascending = self.order(run, "ip")
        assert ascending == ["10.0.2.41", "10.0.2.77", "100.64.36.210", "100.64.36.227", "100.64.36.233", "100.64.37.75", "192.168.9.9"]
        assert self.order(run, "ip", "desc") == ascending[::-1]

    def test_hostname_ignores_case_and_empty_relay_goes_last(self, run):
        assert self.order(run, "hostname")[:3] == ["10.0.2.41", "100.64.36.233", "10.0.2.77"]   # ap-lobby, archer, cpe-77
        assert self.order(run, "relay")[-1] == "192.168.9.9"
        assert self.order(run, "relay", "desc")[-1] == "192.168.9.9"

    def test_default_is_most_recently_seen_first(self, run):
        assert self.order(run, None)[0] == "100.64.36.210"


class TestUplinkFleetStats:
    def stats(self, run, role=None):
        return run(lambda db: get_uplink_fleet_stats(db=db, current_user=None, role=role))

    def test_routers(self, run):
        stats = self.stats(run, "Router")
        assert (stats.kind, stats.device_count, stats.reporting) == ("router", 2, 1)   # the planned router has no samples
        assert (stats.rx_bps_now, stats.tx_bps_now) == (1_000_000_000, 100_000_000)
        assert stats.rx_peak_24h == 2_000_000_000
        assert stats.busiest_24h.name == "000005.R1"
        # Customers at the sites that have a router in scope: Essex (4) and the planned router's NYCHA (2)
        assert (stats.clients, stats.client_sites, stats.client_ports) == (6, 2, None)

    def test_switches(self, run):
        stats = self.stats(run, "access switch")
        assert (stats.kind, stats.device_count, stats.reporting) == ("switch", 2, 1)
        assert stats.rx_bps_now == 100_000_000
        assert stats.busiest_7d.name == "000007.052.SW01"
        assert stats.busiest_7d.bytes == 25 * (100_000_000 + 10_000_000) * 300 // 8   # 24 samples, one of them double
        assert (stats.clients, stats.client_ports, stats.client_sites) == (2, 2, None)

    def test_whole_fleet_adds_the_uplinks_up(self, run):
        stats = self.stats(run)
        assert stats.device_count == 4 and stats.rx_bps_now == 1_100_000_000
        assert stats.rx_peak_24h == 2_200_000_000     # both peaked in the same interval

    def test_a_role_without_routers_or_switches_is_empty(self, run):
        stats = self.stats(run, "no such role")
        assert stats.kind is None and stats.device_count == 0


class TestGlobalSearch:
    def search(self, run, q):
        return run(lambda db: global_search(db=db, current_user=None, q=q))

    def test_too_short_returns_nothing(self, run):
        result = self.search(run, "a")
        assert not (result.devices or result.sites or result.leases or result.prefixes)

    def test_device_by_name_address_serial_and_site(self, run):
        assert [d.name for d in self.search(run, "R1").devices] == ["000005.R1", "000007.R1"]
        assert [d.name for d in self.search(run, "172.27").devices] == ["000005.R1"]
        assert [d.name for d in self.search(run, "HR1").devices] == ["000005.R1"]
        assert [d.name for d in self.search(run, "access switch").devices] == ["000007.052.SW01", "000007.053.SW02"]

    def test_device_by_mac_in_any_notation(self, run):
        for query in ("aabbcc", "AA:BB:CC", "02-00-00-aa-bb-cc"):
            devices = self.search(run, query).devices
            assert [(d.name, d.matched_mac) for d in devices] == [("000007.052.SW01", "02:00:00:AA:BB:CC")]
        assert [d.name for d in self.search(run, "aa:bb:dd").devices] == ["000007.053.SW02"]

    def test_ip_finds_its_lease_and_the_prefix_it_is_in(self, run):
        result = self.search(run, "100.64.36.210")
        assert [lease.ip_address for lease in result.leases] == ["100.64.36.210"] and result.lease_total == 1
        assert [p.prefix for p in result.prefixes] == ["100.64.36.0/23"]

    def test_sites_and_lease_keywords(self, run):
        assert [s.name for s in self.search(run, "bronx").sites] == ["000007"]
        assert self.search(run, "pon 3").lease_total == 2


class TestSites:
    def test_list_counts_only_devices_in_service_as_offline(self, run):
        sites = {s.name: s for s in run(lambda db: list_sites(db=db, current_user=None)).sites}
        nycha = sites["000007"]
        assert (nycha.device_count, nycha.online_count, nycha.offline_count) == (3, 1, 1)   # the planned router is neither
        assert sites["000005"].router_device_name == "000005.R1"
        assert (sites["000099"].device_count, sites["000099"].router_device_id) == (0, None)

    def test_overview(self, run):
        async def overview(db):
            from sqlalchemy import select
            from app.models import Site
            site_id = (await db.execute(select(Site.id).where(Site.name == "000005"))).scalar_one()
            return await get_site_overview(site_id=site_id, db=db, current_user=None)
        result = run(overview)
        assert [d.name for d in result.devices] == ["000005.R1"]
        assert result.active_leases == 4 and [p.prefix for p in result.prefixes] == ["100.64.36.0/23"]
        assert result.uplink is not None and result.uplink.rx_bps == 1_000_000_000

    def test_devices_are_ordered_router_first_and_flag_out_of_service(self, run):
        async def overview(db):
            from sqlalchemy import select
            from app.models import Site
            site_id = (await db.execute(select(Site.id).where(Site.name == "000007"))).scalar_one()
            return await get_site_overview(site_id=site_id, db=db, current_user=None)
        devices = run(overview).devices
        assert [(d.name, d.in_service) for d in devices] == [("000007.R1", False), ("000007.052.SW01", True), ("000007.053.SW02", True)]


class TestOobFleetUsage:
    def test_adds_lte_up_and_names_the_heaviest(self, run):
        usage = run(lambda db: get_oob_fleet_usage(db=db, current_user=None, role="OOB"))
        assert (usage.device_count, usage.reporting) == (3, 2)
        assert usage.month_bytes == 4_000_000_000            # WireGuard left out
        assert usage.last_month_bytes == 5_000_000_000
        assert (usage.heaviest.name, usage.heaviest.bytes) == ("000005.OOB1", 3_000_000_000)

    def test_a_role_without_oob_devices_is_empty(self, run):
        usage = run(lambda db: get_oob_fleet_usage(db=db, current_user=None, role="Router"))
        assert usage.device_count == 0 and usage.month is None


class TestRelayLabels:
    def test_relays_carry_their_label_and_leases_show_it(self, run):
        relays = {r.remote_id: r for r in run(lambda db: list_kea_relays(db=db, current_user=None)).relays}
        assert relays["5c:e9:31:c6:75:3c"].label == "Essex basement OLT"
        assert relays["5c:e9:31:c6:74:4e"].label is None
        assert relays["02:00:00:aa:bb:cc"].device_name == "000007.052.SW01"
        leases = run(lambda db: _leases(db, None, 0, 50, "hc220", None, False)).leases
        assert [lease.relay_label for lease in leases] == ["Essex basement OLT"]

    def test_a_label_is_searchable(self, run):
        assert lease_ips(run, "basement") == ["100.64.36.210"]


class TestPoeFleetStats:
    def stats(self, run, role=None):
        return run(lambda db: get_poe_fleet_stats(db=db, current_user=None, role=role))

    def test_switches(self, run):
        stats = self.stats(run, "Access Switch")
        assert (stats.device_count, stats.reporting) == (2, 1)        # SW02 has PoE but no recent reading
        assert stats.watts_now == 120.0
        assert (stats.ports, stats.ports_powered, stats.ports_fault) == (24, 10, 1)
        assert stats.watts_peak_24h == 240.0
        assert stats.watts_peak_7d == 240.0
        assert (stats.highest.name, stats.highest.watts) == ("000007.052.SW01", 120.0)
        assert [(d.name, d.ports_fault) for d in stats.faulted] == [("000007.052.SW01", 1)]

    def test_everything_adds_devices_up(self, run):
        stats = self.stats(run)
        assert (stats.device_count, stats.reporting, stats.watts_now) == (3, 2, 150.0)
        assert stats.watts_peak_24h == 300.0          # both peaked in the same interval
        assert (stats.ports, stats.ports_powered) == (28, 12)

    def test_a_role_without_poe_is_empty(self, run):
        stats = self.stats(run, "OOB")
        assert stats.device_count == 0 and stats.highest is None
