"""Search, fleet figures and site pages against real PostgreSQL (see conftest for the data)."""
import pytest

from app.api.kea import _leases, list_kea_relays
from app.api.oob import get_oob_fleet_usage
from app.api.search import global_search
from app.api.sites import get_site_overview, list_sites
from app.api.calls import AssignBody, IgnoreBody, assign_call, call_stats, confirm_suggestions, ignore_call, list_callers, list_calls, list_missing_units, waiting_callbacks
from app.api.calls import calls_by_property
from app.api.tickets import CallTicketBody, CommentBody, TicketCreate, TicketUpdate, add_comment, create_ticket, get_ticket, list_tickets, set_call_ticket, update_ticket
from app.api.units import get_unit, list_unit_sites, list_units, lookup_phone
from app.core.calls_sync import fetch_transcripts, store_calls
from app.core.justcall import JustCallError
from app.core.tickets_sync import store_tasks
from app.core.vikunja import VikunjaError, comment_html, text_to_html
from app.core.units import PlannedUnit
from app.core.units_sync import apply_units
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


class TestUnits:
    def names(self, run, **filters):
        params = dict(search=None, site_id=None, building=None, contact=None, include_removed=False, skip=0, limit=100)
        params.update(filters)
        return [u.name for u in run(lambda db: list_units(db=db, current_user=None, **params)).units]

    def test_list_is_ordered_by_site_building_and_unit_number(self, run):
        assert self.names(run) == ["000005.001.Unit9", "000005.001.Unit101", "000005.001.Unit102", "000007.001.Unit101"]
        assert "000005.002.Unit201" in self.names(run, include_removed=True)

    def test_counts_and_first_contact(self, run):
        result = run(lambda db: list_units(db=db, current_user=None, search="essex 101", site_id=None, building=None,
                                           contact=None, include_removed=False, skip=0, limit=100))
        assert (result.total, result.with_contact) == (1, 1)
        unit = result.units[0]
        assert (unit.contact_count, unit.contact_name, unit.contact_phone) == (2, "Maria Lopez", "+1 (954) 555-0142")

    def test_search_by_unit_site_name_and_phone(self, run):
        assert self.names(run, search="102") == ["000005.001.Unit102"]
        assert self.names(run, search="000007") == ["000007.001.Unit101"]
        assert self.names(run, search="maria") == ["000005.001.Unit101"]
        assert self.names(run, search="555-0142") == ["000005.001.Unit101"]
        assert self.names(run, search="(212) 555") == ["000005.001.Unit101", "000007.001.Unit101"]
        assert self.names(run, search="bronx 101") == []            # site location is not searched, name and description are
        assert self.names(run, search="50%") == []

    def test_filters(self, run):
        assert self.names(run, contact="without") == ["000005.001.Unit9", "000005.001.Unit102"]
        assert self.names(run, contact="with") == ["000005.001.Unit101", "000007.001.Unit101"]
        assert self.names(run, building="002", include_removed=True) == ["000005.002.Unit201"]

    def test_sites_with_units(self, run):
        summary = {s.site_name: (s.units, s.with_contact) for s in run(lambda db: list_unit_sites(db=db, current_user=None))}
        assert summary == {"000005": (3, 1), "000007": (1, 1)}

    def test_lookup_returns_every_unit_a_number_is_on_newest_first(self, run):
        matches = run(lambda db: lookup_phone(db=db, current_user=None, phone="212-555-0100"))
        assert [m.unit.name for m in matches] == ["000007.001.Unit101", "000005.001.Unit101"]
        assert run(lambda db: lookup_phone(db=db, current_user=None, phone="+1 (954) 555-0142"))[0].contact.name == "Maria Lopez"
        assert run(lambda db: lookup_phone(db=db, current_user=None, phone="954 555 9999")) == []
        assert run(lambda db: lookup_phone(db=db, current_user=None, phone="abc")) == []

    def test_unit_detail_lists_contacts_newest_first(self, run):
        async def detail(db):
            from sqlalchemy import select
            from app.models import Unit
            unit_id = (await db.execute(select(Unit.id).where(Unit.name == "000005.001.Unit101"))).scalar_one()
            return await get_unit(unit_id=unit_id, db=db, current_user=None)
        unit = run(detail)
        assert [c.name for c in unit.contacts] == ["Maria Lopez", "Property Manager"]
        assert (unit.site_name, unit.building_name, unit.removed) == ("000005", "12 Essex St", False)

    def test_sync_adds_updates_and_removes_without_touching_other_units(self, run):
        """Runs against the shared data, so every plan carries the units that are already there."""
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Site, Unit
            rows = (await db.execute(select(Unit, Site.name).join(Site, Site.id == Unit.site_id).where(Unit.removed_at.is_(None)))).all()
            current = [PlannedUnit(u.netbox_tenant_id, u.name, u.unit, u.description, site, u.group_name, u.building_code, u.building_name) for u, site in rows]
            new = [PlannedUnit(900, "000300.001.Unit1", "1", "first", "000300", "000300.001", "001", "1 New St"),
                   PlannedUnit(901, "000300.001.Unit2", "2", None, "000300", "000300.001", "001", "1 New St")]
            added = await apply_units(db, current + new)
            again = await apply_units(db, current + new)
            renamed = [PlannedUnit(900, "000300.001.Unit1A", "1A", "first", "000300", "000300.001", "001", "1 New St")]
            changed = await apply_units(db, current + renamed)          # 900 renamed, 901 gone
            back = await apply_units(db, current + renamed + new[1:])   # 901 returns
            final = await apply_units(db, current)                      # both gone again
            await db.commit()
            left = (await db.execute(select(Unit.name, Unit.removed_at.isnot(None)).where(Unit.netbox_tenant_id.in_([900, 901])).order_by(Unit.netbox_tenant_id))).all()
            return added, again, changed, back, final, [tuple(r) for r in left]
        added, again, changed, back, final, left = run(scenario)
        assert (added["created"], added["sites_created"], added["removed"]) == (2, 1, 0)   # a unit already marked removed is not counted again
        assert (again["created"], again["updated"], again["removed"], again["sites_created"]) == (0, 0, 0, 0)
        assert (changed["updated"], changed["removed"]) == (1, 1)
        assert (back["updated"], back["removed"]) == (1, 0)
        assert final["removed"] == 2
        assert left == [("000300.001.Unit1A", True), ("000300.001.Unit2", True)]
        assert self.names(run) == ["000005.001.Unit9", "000005.001.Unit101", "000005.001.Unit102", "000007.001.Unit101"]


def jc_row(call_id, number, minutes_ago, *, direction="Incoming", kind="answered", notes=""):
    """A JustCall call-list row, `minutes_ago` before a fixed time."""
    from datetime import datetime, timedelta, timezone
    at = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc) - timedelta(minutes=minutes_ago)
    return {"id": call_id, "contact_number": number, "contact_name": "", "agent_name": "Agent One", "justcall_line_name": "Support",
            "call_date": at.strftime("%Y-%m-%d"), "call_time": at.strftime("%H:%M:%S"),
            "call_info": {"direction": direction, "type": kind, "notes": notes}, "call_duration": {"total_duration": 60}}


class TestCalls:
    """One scenario, in order: these tests share the calls they store."""

    def listing(self, run, **filters):
        params = dict(state="all", direction=None, unit_id=None, site_id=None, days=None, search=None, skip=0, limit=50)
        params.update(filters)
        return run(lambda db: list_calls(db=db, current_user=None, **params))

    def test_store_matches_known_numbers_and_suggests_from_notes(self, run):
        rows = [
            jc_row(1, "19545550142", 50),                                   # Maria's number: one unit, matched on its own
            jc_row(2, "12125550100", 40),                                   # the property manager: two units, left to a person
            jc_row(3, "13475550111", 30, notes="EssexUnit101 no internet"),  # unknown number, the note names a unit
            jc_row(4, "13475550111", 20, kind="voicemail"),                 # same number, no note
            jc_row(5, "18005550199", 10, direction="Outgoing"),             # a vendor
        ]
        first = run(lambda db: _stored(db, rows))
        assert (first["calls"], first["created"], first["matched"], first["suggested"]) == (5, 5, 1, 1)
        again = run(lambda db: _stored(db, rows))
        assert (again["created"], again["updated"], again["matched"]) == (0, 0, 0)

        everything = self.listing(run)
        assert (everything.total, everything.needs_unit, everything.suggested) == (5, 4, 1)
        by_number = {(c.contact_number, c.call_type): c for c in everything.calls}
        assert [c.contact_number for c in everything.calls][0] == "18005550199"          # newest first
        matched = by_number[("19545550142", "answered")]
        assert (matched.unit.name, matched.match_source, matched.candidates) == ("000005.001.Unit101", "auto", [])
        manager = by_number[("12125550100", "answered")]
        assert manager.unit is None and sorted(c.name for c in manager.candidates) == ["000005.001.Unit101", "000007.001.Unit101"]
        assert {c.reason for c in manager.candidates} == {"number"}
        noted = by_number[("13475550111", "answered")]
        assert [(c.name, c.reason) for c in noted.candidates] == [("000005.001.Unit101", "note")]
        assert by_number[("13475550111", "voicemail")].candidates == []

    def test_callers_roll_up_the_waiting_calls_per_number(self, run):
        def callers(**filters):
            params = dict(search=None, sort="calls", suggested=False, skip=0, limit=50)
            params.update(filters)
            return run(lambda db: list_callers(db=db, current_user=None, **params))
        everyone = callers()
        assert (everyone.total, everyone.calls) == (3, 4)
        busiest = everyone.callers[0]
        assert (busiest.contact_number, busiest.calls, busiest.incoming, busiest.last_note) == ("13475550111", 2, 2, "EssexUnit101 no internet")
        assert [(c.name, c.reason) for c in busiest.candidates] == [("000005.001.Unit101", "note")]
        assert [c.contact_number for c in callers(sort="recent").callers][0] == "18005550199"
        assert [c.contact_number for c in callers(suggested=True).callers] == ["13475550111"]
        assert [c.contact_number for c in callers(search="no internet").callers] == ["13475550111"]
        assert [c.contact_number for c in callers(search="212 555").callers] == ["12125550100"]
        manager = callers(search="212 555").callers[0]
        assert len(manager.candidates) == 2 and {c.reason for c in manager.candidates} == {"number"}

    def test_unit_list_shows_its_calls(self, run):
        result = run(lambda db: list_units(db=db, current_user=None, search="000005 101", site_id=None, building=None,
                                           contact=None, include_removed=False, skip=0, limit=100))
        assert result.units[0].call_count == 1 and result.units[0].last_call_at is not None
        sites = {s.site_name: [(b.code, b.units) for b in s.buildings] for s in run(lambda db: list_unit_sites(db=db, current_user=None))}
        assert sites == {"000005": [("001", 3)], "000007": [("001", 1)]}

    def test_global_search_finds_numbers_in_the_call_log(self, run):
        from app.api.search import global_search
        found = run(lambda db: global_search(db=db, current_user=None, q="(347) 555"))
        assert [(c.number, c.calls) for c in found.callers] == [("13475550111", 2)]
        assert run(lambda db: global_search(db=db, current_user=None, q="essex")).callers == []      # words never search numbers
        assert run(lambda db: global_search(db=db, current_user=None, q="555")).callers == []        # too short to be a number

    def test_stats_count_volume_and_what_is_waiting(self, run):
        everything = run(lambda db: call_stats(db=db, current_user=None, days=365, site_id=None))
        assert (everything.calls, everything.incoming, everything.answered, everything.missed, everything.voicemails) == (5, 4, 3, 1, 1)
        assert (everything.waiting_numbers, everything.waiting_calls) == (3, 4)
        recent = run(lambda db: call_stats(db=db, current_user=None, days=1, site_id=None))
        assert (recent.calls, recent.waiting_calls) == (0, 4)                        # what is waiting is not limited to the period

        async def essex(db):
            from sqlalchemy import select
            from app.models import Site
            site_id = (await db.execute(select(Site.id).where(Site.name == "000005"))).scalar_one()
            return await call_stats(db=db, current_user=None, days=365, site_id=site_id)
        assert run(essex).calls == 1                                                 # only the call matched to an Essex unit

    def test_filters_and_search(self, run):
        assert self.listing(run, state="matched").total == 1
        assert self.listing(run, state="suggested").total == 1
        assert self.listing(run, state="needs_unit", direction="incoming").total == 3
        assert self.listing(run, search="(347) 555").total == 2
        assert self.listing(run, search="no internet").total == 1
        assert self.listing(run, search="000005 101").total == 1                       # by the matched unit
        assert self.listing(run, days=1).total == 0                                   # the scenario's calls are old

    def test_assigning_remembers_the_number_for_the_other_calls(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call, Unit, UnitContact
            call = (await db.execute(select(Call).where(Call.justcall_id == 3))).scalar_one()
            unit_id = (await db.execute(select(Unit.id).where(Unit.name == "000005.001.Unit102"))).scalar_one()
            assigned = await assign_call(call_id=call.id, body=AssignBody(unit_id=unit_id, contact_name="Sam Carter"), db=db, current_user=None)
            other = (await db.execute(select(Call).where(Call.justcall_id == 4))).scalar_one()
            contact = (await db.execute(select(UnitContact).where(UnitContact.phone == "13475550111"))).scalar_one()
            return assigned, (other.unit_id == unit_id, other.match_source), (contact.unit_id == unit_id, contact.name, contact.source)
        assigned, other, contact = run(scenario)
        assert (assigned.unit.name, assigned.match_source) == ("000005.001.Unit102", "manual")
        assert other == (True, "auto") and contact == (True, "Sam Carter", "call")
        # A later call from that number arrives already matched
        later = run(lambda db: _stored(db, [jc_row(6, "13475550111", 5)]))
        assert (later["created"], later["matched"]) == (1, 1)
        assert self.listing(run, state="matched").total == 4

    def test_assigning_without_remembering_and_taking_a_unit_off(self, run):
        async def scenario(db):
            from sqlalchemy import func, select
            from app.models import Call, Unit, UnitContact
            call = (await db.execute(select(Call).where(Call.justcall_id == 2))).scalar_one()
            unit_id = (await db.execute(select(Unit.id).where(Unit.name == "000007.001.Unit101"))).scalar_one()
            before = (await db.execute(select(func.count(UnitContact.id)))).scalar_one()
            assigned = await assign_call(call_id=call.id, body=AssignBody(unit_id=unit_id, remember_number=False), db=db, current_user=None)
            after = (await db.execute(select(func.count(UnitContact.id)))).scalar_one()
            cleared = await assign_call(call_id=call.id, body=AssignBody(unit_id=None), db=db, current_user=None)
            return assigned.unit.name, before == after, cleared.unit, len(cleared.candidates)
        assert run(scenario) == ("000007.001.Unit101", True, None, 2)

    def test_assigning_a_whole_number_takes_its_waiting_calls_even_when_it_is_on_several_units(self, run):
        run(lambda db: _stored(db, [jc_row(8, "12125550100", 3)]))          # a second call from the property manager
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call, Unit
            call = (await db.execute(select(Call).where(Call.justcall_id == 8))).scalar_one()
            unit_id = (await db.execute(select(Unit.id).where(Unit.name == "000007.001.Unit101"))).scalar_one()
            await assign_call(call_id=call.id, body=AssignBody(unit_id=unit_id, whole_number=True), db=db, current_user=None)
            rows = (await db.execute(select(Call.unit_id, Call.match_source).where(Call.contact_number == "12125550100"))).all()
            return [(u == unit_id, m) for u, m in rows]
        assert run(scenario) == [(True, "manual"), (True, "manual")]

    def test_setting_a_number_aside_covers_its_later_calls(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call
            call = (await db.execute(select(Call).where(Call.justcall_id == 5))).scalar_one()
            return await ignore_call(call_id=call.id, body=IgnoreBody(ignored=True), db=db, current_user=None)
        assert run(scenario).ignored is True
        run(lambda db: _stored(db, [jc_row(7, "18005550199", 2, direction="Outgoing")]))
        assert self.listing(run, state="ignored").total == 2
        assert self.listing(run).needs_unit == 0                                       # everything has a unit or was set aside

        async def restore(db):
            from sqlalchemy import select
            from app.models import Call
            call = (await db.execute(select(Call).where(Call.justcall_id == 7))).scalar_one()
            return await ignore_call(call_id=call.id, body=IgnoreBody(ignored=False), db=db, current_user=None)
        assert run(restore).ignored is False
        assert self.listing(run, state="ignored").total == 0

    def test_accounts_named_in_notes_without_a_unit_are_grouped_by_property(self, run):
        run(lambda db: _stored(db, [
            jc_row(20, "17185550001", 9, notes="#70 HarborUnit12 - no internet"),
            jc_row(21, "17185550001", 8, notes="Issue : - harborunit12 - follow up"),
            jc_row(22, "17185550002", 7, notes="#71 HarborUnit30 - slow"),
            jc_row(23, "17185550003", 6, notes="#72 NYCHA9MainSt4B - new install"),
            jc_row(24, "17185550004", 5, notes="#73 called back, no answer"),
        ]))
        found = run(lambda db: list_missing_units(db=db, current_user=None))
        assert [(m.property, m.calls, m.accounts, m.examples) for m in found] == [
            ("Harbor", 3, 2, ["HarborUnit12", "HarborUnit30"]), ("NYCHA9MainSt", 1, 1, ["NYCHA9MainSt4B"]),
        ]
        waiting = {c.contact_number: c.noted_account for c in self.listing(run, state="needs_unit").calls}
        assert waiting["17185550003"] == "NYCHA9MainSt4B" and waiting["17185550004"] is None


    def test_transcripts_are_fetched_once_and_kept(self, run):
        from datetime import datetime, timezone
        from sqlalchemy import select
        from app.models.call import Call
        now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)

        def recorded(call_id, minutes_ago):
            row = jc_row(call_id, "13475550177", minutes_ago, direction="Outgoing")
            row["call_info"]["recording"] = "https://example.com/r.mp3"
            row["call_duration"]["conversation_time"] = 45
            return row

        # 31: transcribed; 32: JustCall has nothing for it; 33: ended two minutes ago, too soon to ask
        rows = [recorded(31, 120), recorded(32, 90), recorded(33, 2)]
        run(lambda db: _stored(db, rows))
        client = FakeJustCallAi({31: "Agent One: hello\n+13475550177: hi"})

        async def fetch(db):
            stored = await fetch_transcripts(db, client, now=now)
            await db.commit()
            return stored

        assert run(fetch) == 1 and sorted(client.asked) == [31, 32]
        assert run(fetch) == 0 and sorted(client.asked) == [31, 32]          # neither is asked again within the hour
        # The call list sends no transcript; syncing it again must not wipe the stored one
        run(lambda db: _stored(db, rows))

        async def stored_transcripts(db):
            return dict((await db.execute(select(Call.justcall_id, Call.transcript).where(Call.justcall_id.in_([31, 32, 33])))).all())

        assert run(stored_transcripts) == {31: "Agent One: hello\n+13475550177: hi", 32: None, 33: None}


    def test_clear_suggestions_are_confirmed_together(self, run):
        from sqlalchemy import select
        from app.models.call import Call
        rows = [
            jc_row(41, "13475550201", 9, notes="EssexUnit101 slow wifi"),         # one unit named, twice: clear
            jc_row(42, "13475550201", 8, kind="missed"),
            jc_row(43, "13475550201", 7, notes="follow up EssexUnit101"),
            jc_row(44, "13475550202", 6, notes="EssexUnit101 router swap"),       # also names an account with no unit: left
            jc_row(45, "13475550202", 5, notes="HarborUnit12 moved"),
        ]
        run(lambda db: _stored(db, rows))
        counted = run(lambda db: confirm_suggestions(db=db, current_user=None, dry_run=True))
        assert (counted.numbers, counted.calls, counted.left, counted.applied) == (1, 3, 1, False)
        done = run(lambda db: confirm_suggestions(db=db, current_user=None, dry_run=False))
        assert (done.numbers, done.calls, done.applied) == (1, 3, True)

        async def units_of(db):
            return {i: u for i, u in (await db.execute(select(Call.justcall_id, Call.unit_id).where(Call.justcall_id.in_([41, 42, 43, 44, 45])))).all()}

        after = run(units_of)
        assert after[41] == after[42] == after[43] is not None and after[44] is None and after[45] is None
        assert run(lambda db: lookup_phone(phone="13475550201", db=db, current_user=None))[0].unit.unit == "101"
        again = run(lambda db: confirm_suggestions(db=db, current_user=None, dry_run=False))
        assert (again.numbers, again.calls) == (0, 0)


    def test_calls_by_property_count_units_suggestions_and_noted_accounts(self, run):
        listed = run(lambda db: calls_by_property(db=db, current_user=None, days=None))
        by_name = {p.name: p for p in listed.properties}
        assert listed.calls == sum(p.calls for p in listed.properties) + listed.unattributed
        assert [p.calls for p in listed.properties] == sorted((p.calls for p in listed.properties), reverse=True)
        # A site's row agrees with the call list filtered to that site
        sites = [p for p in listed.properties if p.site_id is not None]
        assert sites
        for p in sites:
            assert self.listing(run, site_id=p.site_id, limit=200).total == p.calls
        # The site's devices in service ride along, offline ones counted
        assert all(0 <= p.devices_offline <= p.devices for p in listed.properties)
        assert all(p.devices == 0 for p in listed.properties if p.site_id is None)
        # Accounts with no unit stand as their property, without a site
        harbor = by_name["Harbor"]
        assert harbor.site_id is None and harbor.search == "Harbor" and harbor.calls >= 1

    def test_support_summary_agrees_with_the_lists(self, run):
        from app.api.calls import support_summary
        summary = run(lambda db: support_summary(db=db, current_user=None))
        stats = run(lambda db: call_stats(db=db, current_user=None, days=7, site_id=None))
        assert summary.waiting_numbers == stats.waiting_numbers
        suggested = run(lambda db: list_callers(db=db, current_user=None, search=None, sort="calls", suggested=True, skip=0, limit=50))
        assert summary.suggested_numbers == suggested.total
        assert summary.suggested_numbers <= summary.waiting_numbers and summary.unassigned_tickets <= summary.open_tickets

    def test_one_call_justcall_refuses_does_not_hold_up_the_transcripts_behind_it(self, run):
        from datetime import datetime, timezone
        now = datetime(2026, 12, 1, 12, 0, tzinfo=timezone.utc)
        rows = []
        for call_id, minutes_ago in ((36, 400), (35, 390)):                  # 35 is the newer, and is asked first
            row = jc_row(call_id, "13475550178", minutes_ago, direction="Outgoing")
            row["call_info"]["recording"] = "https://example.com/r.mp3"
            row["call_duration"]["conversation_time"] = 45
            rows.append(row)
        run(lambda db: _stored(db, rows))
        client = FakeJustCallAi({35: "HTTP 404", 36: "Agent One: hello"})

        async def fetch(db):
            stored = await fetch_transcripts(db, client, now=now)
            await db.commit()
            return stored

        assert run(fetch) == 1 and {35, 36} <= set(client.asked)
        asked = len(client.asked)
        assert run(fetch) == 0 and len(client.asked) == asked               # the refused call is not asked again at once

    def test_confirming_one_call_leaves_the_calls_whose_notes_name_another_unit(self, run):
        from sqlalchemy import select
        from app.models.call import Call
        from app.models.unit import Unit

        async def scenario(db):
            other = (await db.execute(select(Unit).where(Unit.unit == "102"))).scalars().first()
            other.description = "EssexUnit102"
            await db.commit()
            await _stored(db, [
                jc_row(91, "13475550501", 9, notes="EssexUnit101 no internet"),
                jc_row(92, "13475550501", 8, notes="EssexUnit102 slow"),
                jc_row(93, "13475550501", 7),
            ])
            calls = {c.justcall_id: c for c in (await db.execute(select(Call).where(Call.justcall_id.in_([91, 92, 93])))).scalars()}
            await assign_call(call_id=calls[91].id, body=AssignBody(unit_id=calls[91].suggested_unit_id), db=db, current_user=None)
            return calls[91].suggested_unit_id

        unit_101 = run(scenario)

        async def units_of(db):
            return {i: u for i, u in (await db.execute(select(Call.justcall_id, Call.unit_id).where(Call.justcall_id.in_([91, 92, 93])))).all()}

        after = run(units_of)
        assert after[91] == unit_101 and after[93] == unit_101       # the note-less call follows the number
        assert after[92] is None                                     # its note names unit 102: left for a person

    def test_a_unit_taken_off_a_call_is_not_put_back_by_the_sync(self, run):
        from sqlalchemy import select
        from app.models.call import Call

        async def cleared(db):
            call = (await db.execute(select(Call).where(Call.justcall_id == 93))).scalar_one()
            await assign_call(call_id=call.id, body=AssignBody(unit_id=None), db=db, current_user=None)
            await _stored(db, [jc_row(94, "13475550501", 1)])         # the next sync: store, then rematch everything
            return {i: (u, m) for i, u, m in (await db.execute(
                select(Call.justcall_id, Call.unit_id, Call.match_source).where(Call.justcall_id.in_([93, 94])))).all()}

        after = run(cleared)
        assert after[93] == (None, "cleared")
        assert after[94][0] is not None and after[94][1] == "auto"   # a new call from the number still matches

    def test_assigning_a_set_aside_call_brings_the_number_back(self, run):
        from sqlalchemy import select
        from app.models.call import Call
        from app.models.unit import Unit

        async def scenario(db):
            await _stored(db, [jc_row(95, "13475550502", 9), jc_row(96, "13475550502", 8)])
            calls = {c.justcall_id: c for c in (await db.execute(select(Call).where(Call.justcall_id.in_([95, 96])))).scalars()}
            await ignore_call(call_id=calls[95].id, body=IgnoreBody(ignored=True), db=db, current_user=None)
            unit = (await db.execute(select(Unit).where(Unit.unit == "9"))).scalars().first()
            await assign_call(call_id=calls[95].id, body=AssignBody(unit_id=unit.id), db=db, current_user=None)
            await _stored(db, [jc_row(97, "13475550502", 1)])
            return unit.id, {i: (u, g) for i, u, g in (await db.execute(
                select(Call.justcall_id, Call.unit_id, Call.ignored).where(Call.justcall_id.in_([95, 96, 97])))).all()}

        unit_id, after = run(scenario)
        assert after == {95: (unit_id, False), 96: (unit_id, False), 97: (unit_id, False)}

    def test_removing_a_number_from_a_unit_sends_its_matched_calls_back(self, run):
        from sqlalchemy import select
        from app.api.units import delete_contact
        from app.models.call import Call
        from app.models.unit import UnitContact

        async def scenario(db):
            contact = (await db.execute(select(UnitContact).where(UnitContact.phone == "13475550502"))).scalars().first()
            await delete_contact(contact_id=contact.id, db=db, current_user=None)
            return {i: (u, m) for i, u, m in (await db.execute(
                select(Call.justcall_id, Call.unit_id, Call.match_source).where(Call.justcall_id.in_([95, 96, 97])))).all()}

        after = run(scenario)
        assert after[95][1] == "manual" and after[95][0] is not None    # a person placed this one: it stays
        assert after[96] == (None, None) and after[97] == (None, None)

    def test_a_site_with_units_cannot_be_deleted(self, run):
        from sqlalchemy import func, select
        from app.api.sites import delete_site
        from app.models.unit import Unit

        async def scenario(db):
            site_id = (await db.execute(select(Unit.site_id).limit(1))).scalar_one()
            before = (await db.execute(select(func.count(Unit.id)))).scalar_one()
            try:
                await delete_site.__wrapped__(request=None, site_id=site_id, db=db, current_user=None)   # past the rate limiter
                refused = None
            except Exception as error:  # noqa: BLE001
                refused = getattr(error, "status_code", None)
            return refused, before, (await db.execute(select(func.count(Unit.id)))).scalar_one()

        refused, before, after = run(scenario)
        assert refused == 409 and before == after > 0

    def test_callers_nobody_reached_wait_for_a_call_back(self, run):
        from datetime import datetime, timezone
        rows = [
            jc_row(61, "13475550301", 300, kind="missed"),                              # rang twice, we tried once: still waiting
            jc_row(62, "13475550301", 280, kind="voicemail"),
            jc_row(63, "13475550301", 270, direction="Outgoing", kind="unanswered"),
            jc_row(64, "13475550302", 260, kind="abandoned"),                           # we rang back and spoke: done
            jc_row(65, "13475550302", 250, direction="Outgoing"),
            jc_row(66, "13475550303", 240),                                             # spoke, then missed them later: waiting again
            jc_row(67, "13475550303", 230, kind="abandoned"),
            jc_row(68, "13475550304", 60 * 24 * 10, kind="missed"),                     # ten days ago: outside the window
        ]
        run(lambda db: _stored(db, rows))
        now = datetime(2026, 12, 1, 12, 5, tzinfo=timezone.utc)
        waiting = {c.contact_number: c for c in run(lambda db: waiting_callbacks(db, 7, now)) if c.contact_number.startswith("134755503")}
        assert set(waiting) == {"13475550301", "13475550303"}
        first = waiting["13475550301"]
        assert (first.missed, first.kind, first.attempts) == (2, "voicemail", 1) and first.last_attempt_at is not None
        assert (waiting["13475550303"].missed, waiting["13475550303"].attempts) == (1, 0)
        from app.api.calls import callback_matches
        assert callback_matches(first, "(347) 555-0301") and not callback_matches(first, "555-0303")
        assert callback_matches(first, "support voicemail") and not callback_matches(first, "support nobody")
        # Reached by text: off the list, until they ring again without getting through
        from app.api.calls import CallbackDoneBody, mark_callback_done
        marked = run(lambda db: mark_callback_done(body=CallbackDoneBody(contact_number="+1 (347) 555-0303"), db=db, current_user=None))
        assert marked == {"calls": 1}
        assert "13475550303" not in {c.contact_number for c in run(lambda db: waiting_callbacks(db, 7, now))}
        run(lambda db: _stored(db, [jc_row(69, "13475550303", 100, kind="missed")]))
        again = {c.contact_number: c for c in run(lambda db: waiting_callbacks(db, 7, now))}["13475550303"]
        assert (again.missed, again.last_call_id != waiting["13475550303"].last_call_id) == (1, True)
        run(lambda db: mark_callback_done(body=CallbackDoneBody(contact_number="13475550303", done=False), db=db, current_user=None))
        waiting = {c.contact_number: c for c in run(lambda db: waiting_callbacks(db, 7, now)) if c.contact_number.startswith("134755503")}
        assert waiting["13475550303"].missed == 2
        # Most recent first
        order = [c.contact_number for c in run(lambda db: waiting_callbacks(db, 7, now)) if c.contact_number in waiting]
        assert order == ["13475550303", "13475550301"]


class FakeJustCallAi:
    """Stands in for JustCall AI: a transcript for the calls it was given, nothing for the rest."""

    def __init__(self, transcripts):
        self.transcripts, self.asked = transcripts, []

    async def call_ai(self, call_id):
        self.asked.append(call_id)
        if self.transcripts.get(call_id) == "HTTP 404":
            raise JustCallError("JustCall answered with HTTP 404", only_this=True)
        return {"transcript": self.transcripts.get(call_id), "summary": None, "sentiment": None}


async def _stored(db, rows):
    result = await store_calls(db, rows)
    await db.commit()
    return result


class FakeVikunja:
    """Stands in for Vikunja: keeps tasks and comments in memory, in the shapes the real one answers with."""

    def __init__(self):
        self.tasks, self.comments = {}, {}

    async def create_task(self, title, details, priority):
        task_id = 500 + len(self.tasks)
        self.tasks[task_id] = {"id": task_id, "identifier": f"TKT-{task_id}", "title": title, "description": text_to_html(details),
                               "priority": priority, "done": False, "created": "2026-12-01T12:00:00Z", "updated": "2026-12-01T12:00:00Z"}
        return dict(self.tasks[task_id])

    async def test(self):
        if getattr(self, "wrong_address", False):
            raise VikunjaError("Vikunja no longer has this", not_found=True)
        return "Tickets"

    async def get_task(self, task_id):
        if getattr(self, "wrong_address", False):
            raise VikunjaError("Vikunja no longer has this", not_found=True)
        if task_id not in self.tasks:
            raise VikunjaError("Vikunja no longer has this", not_found=True)
        return dict(self.tasks[task_id])

    async def update_task(self, task_id, **changes):
        task = await self.get_task(task_id)
        task.update(changes, updated="2026-12-01T13:00:00Z", done_at="2026-12-01T13:00:00Z" if changes.get("done") else None)
        self.tasks[task_id] = task
        return dict(task)

    async def list_comments(self, task_id):
        return list(self.comments.get(task_id, []))

    async def add_comment(self, task_id, author, text):
        await self.get_task(task_id)
        self.comments.setdefault(task_id, []).append({"id": len(self.comments.get(task_id, [])) + 1, "comment": comment_html(author, text),
                                                      "author": {"username": "rosctl"}, "created": "2026-12-01T12:30:00Z"})


class TestTickets:
    """One scenario, in order: these tests share the tickets they open."""

    vikunja = FakeVikunja()

    @pytest.fixture(autouse=True)
    def _fake_vikunja(self, monkeypatch):
        async def client(db):
            return self.vikunja
        monkeypatch.setattr("app.api.tickets.vikunja_client", client)

    def listing(self, run, **filters):
        params = dict(state="open", assignee=None, unit_id=None, search=None, skip=0, limit=50)
        params.update(filters)
        return run(lambda db: list_tickets(db=db, current_user=None, **params))

    def test_a_ticket_opened_from_a_call_takes_its_unit_and_caller(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call
            call = (await db.execute(select(Call).where(Call.justcall_id == 1))).scalar_one()
            body = TicketCreate(title=" No internet ", details="Lights are off.\n\nCall back after 5", priority=3, call_id=call.id)
            opened = await create_ticket(body=body, db=db, current_user=None)
            try:
                await create_ticket(body=TicketCreate(title="again", call_id=call.id), db=db, current_user=None)
                second = None
            except Exception as error:  # noqa: BLE001
                second = getattr(error, "status_code", None)
            return opened, second
        opened, second = run(scenario)
        assert (opened.title, opened.priority_label, opened.done, opened.calls) == ("No internet", "high", False, 1)
        assert opened.details == "Lights are off.\n\nCall back after 5"
        assert (opened.unit.name, opened.contact_number) == ("000005.001.Unit101", "19545550142")
        assert [c.ticket.identifier for c in opened.linked_calls] == [opened.identifier]
        assert second == 409                                         # a call has one ticket
        TestTickets.first = opened.id

    def test_global_search_finds_a_ticket_by_title_identifier_and_number(self, run):
        def found(q):
            return [(t.identifier, t.title) for t in run(lambda db: global_search(db=db, current_user=None, q=q)).tickets]
        ticket = run(lambda db: get_ticket(ticket_id=TestTickets.first, db=db, current_user=None))
        assert found("no internet") == [(ticket.identifier, "No internet")]
        assert found(ticket.identifier) == [(ticket.identifier, "No internet")]
        assert found("954 555 0142") == [(ticket.identifier, "No internet")]
        assert found("internet nothing-like-this") == []
        assert run(lambda db: global_search(db=db, current_user=None, q="no internet")).tickets[0].unit.startswith("Unit 101 · ")

    def test_other_calls_of_the_unit_and_number_point_at_the_open_ticket(self, run):
        from app.api.calls import list_calls
        ticket = run(lambda db: get_ticket(ticket_id=TestTickets.first, db=db, current_user=None))
        listed = run(lambda db: list_calls(db=db, current_user=None, state="all", direction=None, unit_id=None, site_id=None, days=None, search=None, skip=0, limit=200)).calls
        linked = [c for c in listed if c.ticket and c.ticket.id == ticket.id]
        assert linked and all(c.open_ticket is None for c in linked)                 # the ticket's own calls need no pointer
        same_unit = [c for c in listed if c.ticket is None and c.unit and c.unit.id == ticket.unit.id]
        assert same_unit and all(c.open_ticket.identifier == ticket.identifier for c in same_unit)
        elsewhere = [c for c in listed if c.ticket is None and not (c.unit and c.unit.id == ticket.unit.id) and c.contact_number != ticket.contact_number]
        assert elsewhere and all(c.open_ticket is None for c in elsewhere)

    def test_comments_and_changes_go_to_vikunja_and_come_back(self, run):
        ticket_id = TestTickets.first
        commented = run(lambda db: add_comment(ticket_id=ticket_id, body=CommentBody(text="Tech booked"), db=db, current_user=None))
        assert [(c.author, c.text) for c in commented.comments] == [("rosctl", "Tech booked")]
        changed = run(lambda db: update_ticket(ticket_id=ticket_id, body=TicketUpdate(priority=4, unit_id=None), db=db, current_user=None))
        assert (changed.priority_label, changed.unit, changed.details) == ("urgent", None, "Lights are off.\n\nCall back after 5")
        closed = run(lambda db: add_comment(ticket_id=ticket_id, body=CommentBody(text="Fixed", close=True), db=db, current_user=None))
        assert closed.done and closed.closed_at is not None and len(closed.comments) == 2
        assert (self.listing(run).total, self.listing(run, state="closed").total) == (0, 1)
        reopened = run(lambda db: update_ticket(ticket_id=ticket_id, body=TicketUpdate(done=False), db=db, current_user=None))
        assert reopened.done is False and reopened.closed_at is None

    def test_tasks_made_or_changed_in_vikunja_are_copied(self, run):
        async def scenario(db):
            first = await store_tasks(db, [
                {"id": 900, "identifier": "TKT-900", "title": "Opened in Vikunja", "priority": 5, "done": False, "created": "2026-12-02T09:00:00Z", "updated": "2026-12-02T09:00:00Z"},
                {"id": 500, "identifier": "TKT-500", "title": "No internet at all", "priority": 4, "done": False, "created": "2026-12-01T12:00:00Z", "updated": "2026-12-02T09:00:00Z"},
            ])
            again = await store_tasks(db, [{"id": 900, "identifier": "TKT-900", "title": "Opened in Vikunja", "priority": 5, "done": False, "updated": "2026-12-02T09:00:00Z"}])
            await db.commit()
            return first, again
        first, again = run(scenario)
        assert (first["created"], first["updated"]) == (1, 1) and (again["created"], again["updated"]) == (0, 0)
        everything = self.listing(run)
        assert (everything.total, everything.open, everything.unassigned, everything.mine) == (2, 2, 2, 0)
        assert [(t.identifier, t.title, t.priority_label) for t in everything.tickets] == [
            ("TKT-900", "Opened in Vikunja", "urgent"), ("TKT-500", "No internet at all", "urgent"),
        ]
        assert [t.identifier for t in self.listing(run, search="internet").tickets] == ["TKT-500"]
        assert [t.identifier for t in self.listing(run, search="954555").tickets] == ["TKT-500"]      # the caller's number
        assert self.listing(run, assignee="me").total == 0 and self.listing(run, assignee="none").total == 2

    def test_a_call_can_join_a_ticket_and_a_ticket_deleted_in_vikunja_goes(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call
            call = (await db.execute(select(Call).where(Call.justcall_id == 2))).scalar_one()
            joined = await set_call_ticket(call_id=call.id, body=CallTicketBody(ticket_id=TestTickets.first), db=db, current_user=None)
            detail = await get_ticket(ticket_id=TestTickets.first, db=db, current_user=None)
            left = await set_call_ticket(call_id=call.id, body=CallTicketBody(ticket_id=None), db=db, current_user=None)
            return joined, detail, left
        joined, detail, left = run(scenario)
        assert joined.ticket.id == TestTickets.first and detail.calls == 2 and left.ticket is None
        self.vikunja.tasks.clear()

        async def gone(db):
            try:
                await get_ticket(ticket_id=TestTickets.first, db=db, current_user=None)
            except Exception as error:  # noqa: BLE001
                return getattr(error, "status_code", None)
        assert run(gone) == 404
        assert [t.identifier for t in self.listing(run).tickets] == ["TKT-900"]

    def test_a_ticket_without_a_unit_takes_it_from_the_call_added_to_it(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call
            from app.models.ticket import Ticket
            call = (await db.execute(select(Call).where(Call.justcall_id == 1))).scalar_one()
            ticket = (await db.execute(select(Ticket).where(Ticket.identifier == "TKT-900"))).scalar_one()
            await set_call_ticket(call_id=call.id, body=CallTicketBody(ticket_id=ticket.id), db=db, current_user=None)
        run(scenario)
        placed = self.listing(run).tickets[0]
        assert (placed.unit.name, placed.contact_number, placed.calls) == ("000005.001.Unit101", "19545550142", 1)

    def test_a_ticket_without_a_unit_takes_it_when_its_call_is_placed(self, run):
        async def opened(db):
            from sqlalchemy import select
            from app.models import Call
            await _stored(db, [jc_row(81, "13475550401", 15)])                       # an unknown number: no unit yet
            call = (await db.execute(select(Call).where(Call.justcall_id == 81))).scalar_one()
            ticket = await create_ticket(body=TicketCreate(title="Router blinking", call_id=call.id), db=db, current_user=None)
            return call.id, ticket

        async def placed(db, call_id):
            from sqlalchemy import select
            from app.models.unit import Unit
            unit = (await db.execute(select(Unit).where(Unit.unit == "102"))).scalars().first()
            await assign_call(call_id=call_id, body=AssignBody(unit_id=unit.id), db=db, current_user=None)

        call_id, ticket = run(opened)
        assert ticket.unit is None
        run(lambda db: placed(db, call_id))
        assert run(lambda db: get_ticket(ticket_id=ticket.id, db=db, current_user=None)).unit.unit == "102"

    def live_ticket(self, run):
        """A ticket whose task the stand-in Vikunja still has."""
        async def find(db):
            from sqlalchemy import select
            from app.models.ticket import Ticket
            return (await db.execute(select(Ticket.id).where(Ticket.vikunja_task_id.in_(list(self.vikunja.tasks))).order_by(Ticket.id))).scalars().first()
        return run(find)

    def test_a_wrong_vikunja_address_does_not_delete_tickets(self, run):
        ticket_id = self.live_ticket(run)
        self.vikunja.wrong_address = True
        try:
            async def read(db):
                try:
                    await get_ticket(ticket_id=ticket_id, db=db, current_user=None)
                except Exception as error:  # noqa: BLE001
                    return getattr(error, "status_code", None)
            assert run(read) == 502
        finally:
            self.vikunja.wrong_address = False
        assert run(lambda db: get_ticket(ticket_id=ticket_id, db=db, current_user=None)).id == ticket_id

    def test_saving_unchanged_text_does_not_rewrite_the_description(self, run):
        ticket_id = self.live_ticket(run)
        async def scenario(db):
            from sqlalchemy import select
            from app.models.ticket import Ticket
            row = (await db.execute(select(Ticket).where(Ticket.id == ticket_id))).scalar_one()
            formatted = "<ul><li>first</li><li>second</li></ul>"
            self.vikunja.tasks[row.vikunja_task_id]["description"] = formatted
            shown = (await get_ticket(ticket_id=ticket_id, db=db, current_user=None)).details
            await update_ticket(ticket_id=ticket_id, body=TicketUpdate(title="Renamed", details=shown), db=db, current_user=None)
            kept = self.vikunja.tasks[row.vikunja_task_id]["description"]
            await update_ticket(ticket_id=ticket_id, body=TicketUpdate(details=shown + "\n\nthird"), db=db, current_user=None)
            return formatted, kept, self.vikunja.tasks[row.vikunja_task_id]["description"]

        formatted, kept, rewritten = run(scenario)
        assert kept == formatted and rewritten != formatted and "third" in rewritten

    def test_a_ticket_from_a_call_can_be_opened_without_the_calls_unit(self, run):
        async def scenario(db):
            from sqlalchemy import select
            from app.models import Call
            await _stored(db, [jc_row(82, "19545550142", 3)])                        # Maria's number: matched to unit 101
            call = (await db.execute(select(Call).where(Call.justcall_id == 82))).scalar_one()
            assert call.unit_id is not None
            return await create_ticket(body=TicketCreate(title="Whole building is down", call_id=call.id, unit_id=None), db=db, current_user=None)

        assert run(scenario).unit is None
