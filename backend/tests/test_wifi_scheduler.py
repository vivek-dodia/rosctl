"""WiFi collector helpers."""
import pytest

from app.core.wifi_scheduler import _int, _truthy, band_bucket


@pytest.mark.parametrize("band,bucket", [
    ("2ghz-n", "2g"), ("2ghz-ax", "2g"), ("5ghz-ac", "5g"), ("5ghz-ax", "5g"), ("6ghz-ax", "6g"),
    ("2.4GHz", "2g"), (None, None), ("", None), ("unknown", None),
])
def test_band_bucket(band, bucket):
    assert band_bucket(band) == bucket


def test_truthy():
    assert _truthy("true") and _truthy("yes") and _truthy(True) and _truthy("1")
    assert not _truthy("false") and not _truthy(None) and not _truthy("")


def test_int_tolerates_routeros_suffixes():
    # Registration tables report signal as "-61" and sometimes "-61@HT20-8"
    assert _int("-61") == -61
    assert _int("-61@HT20-8") == -61
    assert _int(None) is None and _int("") is None and _int("n/a") is None
