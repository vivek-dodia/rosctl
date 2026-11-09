"""Capacity thresholds and misplaced-lease detection used by /kea/alerts and the sync log."""
import pytest

from app.core.kea_scheduler import (
    CAPACITY_CRITICAL_PCT, CAPACITY_WARN_PCT, DEFAULT_AP_HOSTNAME_HEURISTIC,
    MISPLACED_REASON_ADOPTED, MISPLACED_REASON_AP_HOSTNAME, MISPLACED_REASON_NETBOX,
    ap_hostname_pattern, misplaced_reason_for, prefix_capacity, utilization_pct,
)
from app.models.kea_prefix import KeaPrefix


def test_thresholds_are_ordered():
    assert 0 < CAPACITY_WARN_PCT < CAPACITY_CRITICAL_PCT <= 100


def test_utilization_pct():
    assert utilization_pct(128, 210) == 61.0
    assert utilization_pct(0, 210) == 0.0
    assert utilization_pct(5, 0) == 0.0
    assert utilization_pct(5, None) == 0.0


def test_prefix_capacity_prefers_pool():
    assert prefix_capacity(KeaPrefix(total_addresses=254, pool_size=210)) == 210
    assert prefix_capacity(KeaPrefix(total_addresses=254, pool_size=None)) == 254


class TestApHostnamePattern:
    def test_configured_pattern_wins(self):
        pat = ap_hostname_pattern(r"^wifi-")
        assert pat.search("wifi-01") and not pat.search("000007.011.fl1.ap01")

    def test_invalid_or_empty_falls_back_to_heuristic(self):
        assert ap_hostname_pattern("").pattern == DEFAULT_AP_HOSTNAME_HEURISTIC
        assert ap_hostname_pattern("(unclosed").pattern == DEFAULT_AP_HOSTNAME_HEURISTIC

    @pytest.mark.parametrize("hostname", [
        "000007.011.fl1.ap01", "000007.069.fl01.AP01", "ap", "ap1", "ap-2", "site_ap03", "ap01.site.example",
    ])
    def test_heuristic_matches_access_points(self, hostname):
        assert ap_hostname_pattern("").search(hostname)

    @pytest.mark.parametrize("hostname", ["apple-tv", "hc220-g5", "laptop", "Galaxy-S24", "ap1234", "snap"])
    def test_heuristic_ignores_customer_devices(self, hostname):
        assert not ap_hostname_pattern("").search(hostname)


class TestMisplacedReason:
    ap_re = ap_hostname_pattern("")

    def test_adopted_device_wins(self):
        assert misplaced_reason_for("ap01", device_id=7, pending_source="netbox", ap_re=self.ap_re) == MISPLACED_REASON_ADOPTED

    def test_netbox_pending(self):
        assert misplaced_reason_for("whatever", None, "netbox", self.ap_re) == MISPLACED_REASON_NETBOX

    def test_kea_pattern_pending_is_not_netbox(self):
        # A `kea`-discovered CPE waiting for adoption is exactly where it should be
        assert misplaced_reason_for("hc220-g5", None, "kea", self.ap_re) is None

    def test_ap_hostname(self):
        assert misplaced_reason_for("000007.011.fl1.ap01", None, None, self.ap_re) == MISPLACED_REASON_AP_HOSTNAME

    def test_customer_lease(self):
        assert misplaced_reason_for("Galaxy-S24", None, None, self.ap_re) is None
        assert misplaced_reason_for(None, None, None, self.ap_re) is None
