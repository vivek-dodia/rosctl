"""MAC vendor classification used by the Kea lease table."""
import pytest

from app.core import mac_vendor
from app.core.mac_vendor import (
    VENDOR_CLASS_KNOWN, VENDOR_CLASS_MIKROTIK, VENDOR_CLASS_RANDOMIZED, VENDOR_CLASS_UNKNOWN,
    classify_mac, get_oui_prefix, is_locally_administered,
)


@pytest.mark.parametrize("mac,expected", [
    ("D0:EA:11:B9:81:B7", False),  # globally unique (MikroTik)
    ("D2:EA:11:B9:81:B7", True),   # 0xD2 has the U/L bit set
    ("02:00:00:00:00:01", True),
    ("06:AA:BB:CC:DD:EE", True),
    ("0A:AA:BB:CC:DD:EE", True),
    ("0E:AA:BB:CC:DD:EE", True),
    ("00:AA:BB:CC:DD:EE", False),
    ("", False), ("zz", False),
])
def test_is_locally_administered(mac, expected):
    assert is_locally_administered(mac) is expected


def test_get_oui_prefix():
    assert get_oui_prefix("d0:ea:11:b9:81:b7") == "D0EA11"
    assert get_oui_prefix("d0ea") == ""


class TestClassifyMac:
    def test_mikrotik_by_vendor_name(self, monkeypatch):
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: "Routerboard.com")
        assert classify_mac("D0:EA:11:00:00:01") == ("Routerboard.com", VENDOR_CLASS_MIKROTIK)
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: "MikroTik SIA")
        assert classify_mac("D0:EA:11:00:00:01")[1] == VENDOR_CLASS_MIKROTIK

    def test_known_vendor_trailing_dot_normalised(self, monkeypatch):
        # The IEEE file lists both "TP-Link Systems Inc" and "TP-Link Systems Inc."; one vendor, one row
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: "TP-Link Systems Inc.")
        assert classify_mac("E4:FA:C4:00:00:01") == ("TP-Link Systems Inc", VENDOR_CLASS_KNOWN)

    def test_randomized_when_unknown_and_local_bit(self, monkeypatch):
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: None)
        assert classify_mac("D2:EA:11:00:00:01") == (None, VENDOR_CLASS_RANDOMIZED)

    def test_unknown_when_global_and_not_in_db(self, monkeypatch):
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: None)
        assert classify_mac("D0:EA:11:00:00:01") == (None, VENDOR_CLASS_UNKNOWN)

    def test_vendor_wins_over_local_bit(self, monkeypatch):
        # A registered OUI with the local bit set (rare, but the database is the authority)
        monkeypatch.setattr(mac_vendor, "lookup_vendor", lambda mac: "Some Vendor")
        assert classify_mac("D2:EA:11:00:00:01") == ("Some Vendor", VENDOR_CLASS_KNOWN)
