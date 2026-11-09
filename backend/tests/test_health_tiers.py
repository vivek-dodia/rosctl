"""Role-tiered health check cadence."""
from app.core.health_scheduler import (
    PING_CHECK_INTERVAL, ROLE_FAILURE_THRESHOLDS, ROLE_PING_INTERVALS, HealthCheckScheduler,
)


def test_defaults_are_at_least_the_loop_tick():
    assert all(v >= PING_CHECK_INTERVAL for v in ROLE_PING_INTERVALS.values())
    assert ROLE_PING_INTERVALS["router"] <= ROLE_PING_INTERVALS["switch"] <= ROLE_PING_INTERVALS["ap"] <= ROLE_PING_INTERVALS["cpe"]


def test_role_intervals_from_settings():
    intervals = HealthCheckScheduler._role_intervals({
        "health_ping_interval_router": "45",
        "health_ping_interval_ap": "600",
        "health_ping_interval_cpe": "10",      # below the tick: ignored
        "health_ping_interval_switch": "abc",  # not a number: ignored
        "health_ping_interval_other": "",      # unset: default
    })
    assert intervals["router"] == 45
    assert intervals["ap"] == 600
    assert intervals["cpe"] == ROLE_PING_INTERVALS["cpe"]
    assert intervals["switch"] == ROLE_PING_INTERVALS["switch"]
    assert intervals["other"] == ROLE_PING_INTERVALS["other"]


def test_failure_threshold_by_role():
    assert HealthCheckScheduler.failure_threshold_for("router") == ROLE_FAILURE_THRESHOLDS["router"]
    assert HealthCheckScheduler.failure_threshold_for("cpe") == 2
    assert HealthCheckScheduler.failure_threshold_for(None) == ROLE_FAILURE_THRESHOLDS["router"]
    assert HealthCheckScheduler.failure_threshold_for("unknown-role") == ROLE_FAILURE_THRESHOLDS["router"]
