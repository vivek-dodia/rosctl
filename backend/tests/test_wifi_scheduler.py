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


def test_pick_busiest_ap():
    from datetime import datetime, timezone

    from app.api.wifi import pick_busiest

    t1 = datetime(2026, 11, 10, 9, 0, tzinfo=timezone.utc)
    t2 = datetime(2026, 11, 10, 20, 0, tzinfo=timezone.utc)
    rows = [(1, "ap-lobby", 14, t1), (2, "ap-gym", 31, t1), (3, "ap-roof", 31, t2), (4, None, 2, t2)]
    best = pick_busiest(rows)
    # Ties go to the most recent peak
    assert (best.device_id, best.name, best.peak_clients, best.peak_at) == (3, "ap-roof", 31, t2)
    assert pick_busiest([(4, None, 2, t2)]).name == "Device 4"
    # An AP that never had a client is not "busiest"
    assert pick_busiest([(1, "ap-lobby", 0, t1)]) is None
    assert pick_busiest([]) is None
