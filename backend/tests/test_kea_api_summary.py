"""Kea read API: summary maths over prefix rows (pure, no database)."""
from datetime import datetime, timezone

from app.api.kea import HISTORY_RANGES, _capacity, _pct, _prefix_response, _summary
from app.models.kea_prefix import KeaPrefix


def _row(id: int, prefix: str, site: str | None = "000007", *, total: int, active: int, mikrotik: int = 0,
         pool: int | None = None, subnet: int | None = None, container: bool = False,
         assigned: int | None = None) -> KeaPrefix:
    return KeaPrefix(
        id=id, netbox_prefix_id=id, prefix=prefix, site_name=site, is_container=container,
        total_addresses=total, active_leases=active, mikrotik_leases=mikrotik,
        pool_size=pool, kea_subnet_id=subnet, assigned_addresses=assigned,
        last_synced_at=datetime(2026, 11, 9, tzinfo=timezone.utc),
    )


def test_pct():
    assert _pct(128, 210) == 61.0
    assert _pct(1, 3) == 33.3
    assert _pct(5, 0) == 0.0
    assert _pct(5, None) == 0.0


def test_capacity_prefers_pool():
    assert _capacity(_row(1, "100.65.1.0/24", total=254, active=0, pool=210)) == 210
    assert _capacity(_row(1, "100.65.1.0/24", total=254, active=0)) == 254


class TestPrefixResponse:
    def test_pool_based_utilization_with_prefix_fallback_shown(self):
        r = _prefix_response(_row(1, "100.65.55.0/24", total=254, active=128, pool=210, subnet=55, assigned=128))
        assert r.utilization == 61.0           # against the pool
        assert r.prefix_utilization == 50.4    # against the /24
        assert r.kea_subnet_id == 55 and r.pool_size == 210

    def test_no_kea_subnet_uses_prefix_size(self):
        r = _prefix_response(_row(1, "100.65.55.0/24", total=254, active=0))
        assert r.utilization == 0.0 and r.pool_size is None


class TestSummary:
    def _rows(self):
        return [
            _row(10, "100.64.0.0/10", site=None, total=4_194_302, active=3, container=True),  # unpooled leases
            _row(16, "100.65.0.0/16", total=65_534, active=0, container=True),
            _row(1, "100.65.1.0/24", total=254, active=12, pool=210, subnet=1, mikrotik=1),
            _row(2, "100.65.2.0/24", total=254, active=21, pool=210, subnet=2),
            _row(3, "100.65.3.0/24", total=254, active=0),                                # not on DHCP yet
            _row(4, "100.64.36.0/22", site="000005", total=1022, active=342, pool=978, subnet=5001),
        ]

    def test_leaves_only_and_pool_capacity(self):
        s = _summary(self._rows())
        assert s.prefixes == 4                      # parents excluded
        assert s.sites == 2 and s.sites_with_leases == 2
        assert s.total_addresses == 254 * 3 + 1022
        assert s.pool_addresses == 210 + 210 + 978  # prefix 3 (no Kea subnet) adds nothing
        assert s.active_leases == 12 + 21 + 342     # parents' leases are not in the total...
        assert s.unpooled_leases == 3               # ...they are reported here
        assert s.mikrotik_leases == 1
        assert s.prefixes_without_subnet == 1
        assert s.utilization == round(375 / 1398 * 100, 1)

    def test_prefix_size_fallback_when_no_subnet_known_anywhere(self):
        s = _summary([_row(1, "100.65.1.0/24", total=254, active=127), _row(2, "100.65.2.0/24", total=254, active=0)])
        assert s.pool_addresses == 508 and s.utilization == 25.0

    def test_empty(self):
        s = _summary([])
        assert s.prefixes == 0 and s.utilization == 0.0 and s.last_synced_at is None


def test_history_ranges_keep_point_counts_bounded():
    for key, (window, step) in HISTORY_RANGES.items():
        assert window % step == 0, key
        assert window // step <= 200, f"{key} would return {window // step} points"
