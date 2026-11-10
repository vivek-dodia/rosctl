"""WiFi collector helpers."""
import pytest

from app.core.wifi_scheduler import WEAK_SIGNAL_DBM, _int, _truthy, band_bucket, signal_stats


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


def test_signal_stats_mean_and_weak_count():
    assert signal_stats([-50, -60, -80, -76]) == (-66, 2)
    # Exactly at the threshold is not weak
    assert signal_stats([WEAK_SIGNAL_DBM, WEAK_SIGNAL_DBM - 1]) == (-76, 1)


def test_signal_stats_ignores_missing_and_bogus_readings():
    assert signal_stats([None, -60, 0, -70]) == (-65, 0)


def test_signal_stats_is_none_without_data():
    # "No data" must not be stored as an average of zero or as zero weak clients
    assert signal_stats([]) == (None, None)
    assert signal_stats([None, None]) == (None, None)
