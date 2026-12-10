"""Global search (Cmd+K): the pure helpers. The queries are exercised against PostgreSQL by hand."""
from app.api.search import ip_address_of, matching_mac


def test_ip_address_of():
    assert ip_address_of("100.64.36.210") == "100.64.36.210"
    for term in ["100.64.36", "100.64.36.0/24", "aabb", "", "999.1.1.1"]:
        assert ip_address_of(term) is None


def test_matching_mac_finds_the_device_mac_that_contains_the_fragment():
    macs = [None, "02:00:00:aa:bb:cc", "02-00-00-AA-BB-CD"]
    assert matching_mac("AA:BB", macs) == "02:00:00:AA:BB:CC"
    assert matching_mac("BB:CD", macs) == "02:00:00:AA:BB:CD"
    assert matching_mac("FF:FF", macs) is None
    assert matching_mac(None, macs) is None
