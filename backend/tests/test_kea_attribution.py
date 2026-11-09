"""Lease → prefix attribution: the numbers on the Kea DHCP page depend on this being right."""
import pytest

from app.core import kea_scheduler
from app.core.kea_scheduler import attribute_leases, parse_prefixes, usable_addresses


@pytest.fixture(autouse=True)
def no_oui_lookups(monkeypatch):
    """MikroTik detection goes through the OUI database; pin it to a MAC prefix for the tests."""
    monkeypatch.setattr(kea_scheduler, "_is_mikrotik", lambda mac: mac.startswith("D4:CA:6D"))


class TestParsePrefixes:
    def test_sorted_longest_first_then_id(self, make_prefix):
        parsed = parse_prefixes([
            make_prefix(1, "100.64.0.0/10", status="container"),
            make_prefix(3, "100.65.2.0/24"),
            make_prefix(2, "100.65.1.0/24"),
            make_prefix(4, "100.65.0.0/16", children=2),
        ])
        assert [(nb.id, net.prefixlen) for nb, net in parsed] == [(2, 24), (3, 24), (4, 16), (1, 10)]

    def test_ipv6_and_garbage_skipped(self, make_prefix, caplog):
        parsed = parse_prefixes([
            make_prefix(1, "2001:db8::/48"),
            make_prefix(2, "not a prefix"),
            make_prefix(3, "100.65.1.0/24"),
        ])
        assert [nb.id for nb, _ in parsed] == [3]
        assert "non-IPv4" in caplog.text and "unparsable" in caplog.text

    def test_duplicate_cidr_kept_but_warned(self, make_prefix, caplog):
        parsed = parse_prefixes([make_prefix(1, "100.65.1.0/24"), make_prefix(2, "100.65.1.0/24")])
        assert [nb.id for nb, _ in parsed] == [1, 2]
        assert "duplicate" in caplog.text

    def test_host_bits_normalised(self, make_prefix):
        (_, net), = parse_prefixes([make_prefix(1, "100.65.1.7/24")])
        assert str(net) == "100.65.1.0/24"


class TestAttributeLeases:
    def test_lease_counts_once_in_most_specific_prefix(self, make_prefix, make_lease):
        parsed = parse_prefixes([
            make_prefix(10, "100.64.0.0/10", status="container"),
            make_prefix(16, "100.65.0.0/16", children=1),
            make_prefix(24, "100.65.55.0/24"),
        ])
        active, mikrotik, by_ip = attribute_leases(parsed, [
            make_lease("100.65.55.42", mac="AA:BB:CC:00:00:01"),
            make_lease("100.65.55.43", mac="D4:CA:6D:00:00:02"),  # MikroTik
            make_lease("100.65.11.43", mac="AA:BB:CC:00:00:03"),  # in the /16 but no /24 carries the role
            make_lease("100.70.0.9", mac="AA:BB:CC:00:00:04"),    # only the /10 covers it
            make_lease("192.0.2.41", mac="AA:BB:CC:00:00:05"),    # outside every prefix
        ])
        assert active == {24: 2, 16: 1, 10: 1}
        assert mikrotik == {24: 1, 16: 0, 10: 0}
        assert by_ip == {"100.65.55.42": 24, "100.65.55.43": 24, "100.65.11.43": 16, "100.70.0.9": 10}
        assert sum(active.values()) == 4  # every in-scope lease exactly once

    def test_duplicate_cidr_first_row_gets_leases(self, make_prefix, make_lease):
        parsed = parse_prefixes([make_prefix(2, "100.65.1.0/24"), make_prefix(1, "100.65.1.0/24")])
        active, _, _ = attribute_leases(parsed, [make_lease("100.65.1.50")])
        assert active == {1: 1, 2: 0}  # deterministic: lowest NetBox id wins

    def test_bad_and_ipv6_addresses_ignored(self, make_prefix, make_lease):
        parsed = parse_prefixes([make_prefix(1, "100.65.1.0/24")])
        active, _, by_ip = attribute_leases(parsed, [make_lease("bogus"), make_lease("2001:db8::1")])
        assert active == {1: 0} and by_ip == {}

    def test_empty_inputs(self):
        assert attribute_leases([], []) == ({}, {}, {})


class TestUsableAddresses:
    @pytest.mark.parametrize("cidr,expected", [
        ("100.65.1.0/24", 254), ("100.64.36.0/22", 1022), ("100.64.0.0/10", 4_194_302),
        ("10.0.0.0/30", 2), ("10.0.0.0/31", 2), ("10.0.0.1/32", 1),
    ])
    def test_ipv4(self, cidr, expected):
        import ipaddress
        assert usable_addresses(ipaddress.ip_network(cidr)) == expected
