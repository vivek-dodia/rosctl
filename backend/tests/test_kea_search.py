"""Lease search box: query parsing (pure). The SQL built from it is exercised against PostgreSQL by hand."""
import pytest

from app.core.kea_search import LeaseSearch, cidr_network, like_pattern, mac_fragment, parse_lease_search


class TestParseLeaseSearch:
    def test_free_text_terms(self):
        assert parse_lease_search("  hc220  100.64.36 ") == LeaseSearch(terms=("hc220", "100.64.36"))

    @pytest.mark.parametrize("query", ["pon 3", "PON 3", "pon3", "pon:3", "pon=3", "Pon#3"])
    def test_pon_spellings(self, query):
        assert parse_lease_search(query) == LeaseSearch(pon=3)

    def test_keywords_combine_with_text(self):
        assert parse_lease_search("OLT02 pon 3 onu:7 vlan 1055") == LeaseSearch(terms=("OLT02",), pon=3, onu=7, vlan=1055)

    def test_keyword_without_a_number_is_text(self):
        assert parse_lease_search("pon") == LeaseSearch(terms=("pon",))
        assert parse_lease_search("vlan cx") == LeaseSearch(terms=("vlan", "cx"))
        assert parse_lease_search("onu TPLG-31A119DA") == LeaseSearch(terms=("onu", "TPLG-31A119DA"))

    @pytest.mark.parametrize("query", [None, "", "   "])
    def test_empty(self, query):
        assert parse_lease_search(query).is_empty


class TestMacFragment:
    @pytest.mark.parametrize("term", ["aabb", "AABB", "aa:bb", "AA:BB", "aa-bb", "AA-BB", "aabb.", "aa:bb:"])
    def test_every_notation_reads_the_same(self, term):
        assert mac_fragment(term) == "AA:BB"

    def test_longer_and_partial_forms(self):
        assert mac_fragment("a2254a04b0c4") == "A2:25:4A:04:B0:C4"
        assert mac_fragment("A2-25-4A-04-B0-C4") == "A2:25:4A:04:B0:C4"
        assert mac_fragment("a225.4a04.b0c4") == "A2:25:4A:04:B0:C4"
        assert mac_fragment("aabbc") == "AA:BB:C"
        assert mac_fragment("a:bb") == "A:BB"
        assert mac_fragment("1055") == "10:55"

    @pytest.mark.parametrize("term", [
        "100.64.36.210", "10.0.2.41", "hc220", "ether3", "sfp-sfpplus2", "a", "", "::", "TPLG-31A119DA",
        "a2254a04b0c4ff", "aa:bb:cc:dd:ee:ff:00", "100.64.36.0/24",
    ])
    def test_not_a_mac(self, term):
        assert mac_fragment(term) is None


class TestCidrNetwork:
    def test_networks(self):
        assert cidr_network("100.64.36.0/24") == "100.64.36.0/24"
        assert cidr_network("100.64.36.17/24") == "100.64.36.0/24"

    @pytest.mark.parametrize("term", ["100.64.36.0", "eth 0/14", "1/0/3", "abc/24", "100.64.36.0/33"])
    def test_not_a_network(self, term):
        assert cidr_network(term) is None


def test_like_pattern_escapes_wildcards():
    assert like_pattern("a_b%c\\d") == "%a\\_b\\%c\\\\d%"
