"""Kea scheduler helpers: hostname matching, classification, filters, role gate."""
import pytest

from app.core.kea_scheduler import (
    _compile, _in_subnet_filter, _parse_subnet_filter, _role_matches, classify_lease,
    find_lease_for_name, hostname_key, pending_serial_for_mac,
)


class TestHostnameKey:
    @pytest.mark.parametrize("raw,expected", [
        ("000007.032.FL1.AP01", "000007.032.fl1.ap01"), ("ap01.", "ap01"), ("  AP01  ", "ap01"),
        ("", None), (None, None), (".", None),
    ])
    def test_normalises(self, raw, expected):
        assert hostname_key(raw) == expected


class TestFindLeaseForName:
    def _by_host(self, make_lease, *names):
        leases = {}
        for i, name in enumerate(names):
            lease = make_lease(f"100.65.1.{10 + i}", mac=f"AA:BB:CC:00:00:{i:02X}", hostname=name)
            leases[hostname_key(name)] = lease
        return leases

    def test_exact_match_case_insensitive(self, make_lease):
        by_host = self._by_host(make_lease, "000007.018.ap01")
        assert find_lease_for_name(by_host, "000007.018.AP01") is by_host["000007.018.ap01"]

    def test_dns_suffix_match(self, make_lease):
        by_host = self._by_host(make_lease, "ap01.site.example")
        assert find_lease_for_name(by_host, "ap01") is by_host["ap01.site.example"]

    def test_ambiguous_suffix_refused(self, make_lease):
        by_host = self._by_host(make_lease, "ap01.a.example", "ap01.b.example")
        assert find_lease_for_name(by_host, "ap01") is None

    def test_never_matches_shorter_prefix(self, make_lease):
        # "000007.032.FL1.AP01" must not match a lease called "000007.032.FL1.AP011"
        by_host = self._by_host(make_lease, "000007.032.fl1.ap011")
        assert find_lease_for_name(by_host, "000007.032.FL1.AP01") is None

    def test_tries_candidates_in_order(self, make_lease):
        by_host = self._by_host(make_lease, "renamed-identity")
        assert find_lease_for_name(by_host, "netbox-name", "renamed-identity") is by_host["renamed-identity"]

    def test_empty_names(self, make_lease):
        assert find_lease_for_name(self._by_host(make_lease, "x"), None, "") is None


class TestClassifyLease:
    def test_ap_before_cpe(self, make_lease):
        ap, cpe = _compile(r"ap\d+"), _compile(r".*")
        assert classify_lease(make_lease("1.1.1.1", hostname="000007.011.fl1.ap01"), ap, cpe) == "ap"
        assert classify_lease(make_lease("1.1.1.1", hostname="hc220-g5"), ap, cpe) == "cpe"

    def test_no_hostname_or_no_pattern(self, make_lease):
        assert classify_lease(make_lease("1.1.1.1", hostname=None), _compile("ap"), None) is None
        assert classify_lease(make_lease("1.1.1.1", hostname="ap01"), None, None) is None

    def test_invalid_pattern_compiles_to_none(self):
        assert _compile("(unclosed") is None
        assert _compile("   ") is None


class TestSubnetFilter:
    def test_parse_mixed(self):
        ids, nets = _parse_subnet_filter("5, 7,192.0.2.0/24, junk ,")
        assert ids == {5, 7}
        assert [str(n) for n in nets] == ["192.0.2.0/24"]

    def test_filter_semantics(self, make_lease):
        ids, nets = _parse_subnet_filter("5, 192.0.2.0/24")
        assert _in_subnet_filter(make_lease("1.2.3.4", subnet_id=5), ids, nets)
        assert _in_subnet_filter(make_lease("192.0.2.41", subnet_id=99), ids, nets)
        assert not _in_subnet_filter(make_lease("100.65.1.1", subnet_id=99), ids, nets)
        assert _in_subnet_filter(make_lease("100.65.1.1", subnet_id=99), set(), [])  # empty filter = everything


class TestRoleGate:
    def test_exact_case_insensitive(self):
        assert _role_matches("access point", "Access Point")
        assert _role_matches(" Access Point ", "access point")

    def test_empty_wanted_never_matches(self):
        # The whole point of the gate: with no role configured, nothing is looked up in Kea
        assert not _role_matches("Access Point", "")
        assert not _role_matches("Access Point", "   ")

    def test_other_roles_do_not_match(self):
        assert not _role_matches("Router", "Access Point")
        assert not _role_matches(None, "Access Point")


def test_pending_serial_for_mac():
    assert pending_serial_for_mac("D0:EA:11:B9:81:B7") == "kea_d0ea11b981b7"
