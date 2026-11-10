"""RouterOS session reuse: checkout, expiry, stale-session retry and limits."""
from types import SimpleNamespace

import pytest
from routeros_api.exceptions import RouterOsApiCommunicationError, RouterOsApiConnectionError

from app.core.routeros_pool import RouterOSSessionPool, device_pool_key


class FakeConnection:
    def __init__(self, log):
        self.connected = False
        self.log = log
        log.append(self)

    def get_api(self):
        self.connected = True
        return self

    def disconnect(self):
        self.connected = False


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


@pytest.fixture
def setup():
    clock = Clock()
    opened = []
    pool = RouterOSSessionPool(max_idle_per_device=2, max_idle_total=3, idle_ttl=30, clock=clock)
    return pool, clock, opened, lambda: FakeConnection(opened)


def test_second_read_reuses_the_session(setup):
    pool, _, opened, factory = setup
    assert pool.run_read("a", factory, lambda api: "one") == "one"
    assert pool.run_read("a", factory, lambda api: "two") == "two"
    assert len(opened) == 1 and opened[0].connected
    assert pool.stats["reused"] == 1 and pool.stats["opened"] == 1


def test_sessions_are_not_shared_between_devices(setup):
    pool, _, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)
    pool.run_read("b", factory, lambda api: None)
    assert len(opened) == 2 and pool.idle_count == 2


def test_a_session_in_use_is_not_handed_out_again(setup):
    pool, _, opened, factory = setup

    def outer(api):
        # A concurrent read for the same device must get its own session
        return pool.run_read("a", factory, lambda inner: inner is not api)

    assert pool.run_read("a", factory, outer) is True
    assert len(opened) == 2 and pool.idle_count == 2


def test_expired_session_is_closed_and_replaced(setup):
    pool, clock, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)
    clock.now = 31
    pool.run_read("a", factory, lambda api: None)
    assert len(opened) == 2 and not opened[0].connected and opened[1].connected


def test_prune_closes_only_expired_sessions(setup):
    pool, clock, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)
    clock.now = 20
    pool.run_read("b", factory, lambda api: None)
    clock.now = 35
    assert pool.prune() == 1
    assert not opened[0].connected and opened[1].connected and pool.idle_count == 1


def test_stale_reused_session_is_retried_once_on_a_fresh_one(setup):
    pool, _, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)
    calls = []

    def read(api):
        calls.append(api)
        if len(calls) == 1:
            raise RouterOsApiConnectionError("connection reset")
        return "fresh"

    assert pool.run_read("a", factory, read) == "fresh"
    assert len(opened) == 2 and not opened[0].connected and pool.stats["retried"] == 1
    assert pool.idle_count == 1


def test_failure_on_a_new_session_is_not_retried(setup):
    pool, _, opened, factory = setup
    calls = []

    def read(api):
        calls.append(api)
        raise OSError("no route to host")

    with pytest.raises(OSError):
        pool.run_read("a", factory, read)
    assert len(calls) == 1 and pool.idle_count == 0 and not opened[0].connected


def test_retry_failure_propagates_and_leaves_nothing_idle(setup):
    pool, _, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)

    def read(api):
        raise RouterOsApiConnectionError("down")

    with pytest.raises(RouterOsApiConnectionError):
        pool.run_read("a", factory, read)
    assert len(opened) == 2 and pool.idle_count == 0
    assert not any(c.connected for c in opened)


def test_router_error_reply_keeps_the_session(setup):
    pool, _, opened, factory = setup

    def read(api):
        raise RouterOsApiCommunicationError("no such command", b"no such command")

    with pytest.raises(RouterOsApiCommunicationError):
        pool.run_read("a", factory, read)
    assert pool.idle_count == 1 and opened[0].connected


def test_unexpected_error_closes_the_session(setup):
    pool, _, opened, factory = setup
    with pytest.raises(ValueError):
        pool.run_read("a", factory, lambda api: int("x"))
    assert pool.idle_count == 0 and not opened[0].connected


def test_idle_limits_per_device_and_in_total(setup):
    pool, _, opened, factory = setup

    def nested(depth, key):
        if depth == 0:
            return None
        return pool.run_read(key, factory, lambda api: nested(depth - 1, key))

    nested(3, "a")                      # three concurrent sessions, limit is two per device
    assert pool.idle_count == 2
    nested(2, "b")                      # total limit is three
    assert pool.idle_count == 3
    assert sum(c.connected for c in opened) == 3


def test_close_all(setup):
    pool, _, opened, factory = setup
    pool.run_read("a", factory, lambda api: None)
    pool.run_read("b", factory, lambda api: None)
    pool.close_all()
    assert pool.idle_count == 0 and not any(c.connected for c in opened)


def test_pool_key_changes_with_endpoint_and_credential():
    base = dict(id=1, host="192.0.2.1", api_port=8728, api_user="admin", api_password="enc-a",
                api_ssl=False, api_ssl_verify=False)
    key = device_pool_key(SimpleNamespace(**base))
    assert key == device_pool_key(SimpleNamespace(**base))
    for field, value in [("host", "192.0.2.2"), ("api_port", 8729), ("api_user", "ops"),
                         ("api_password", "enc-b"), ("api_ssl", True)]:
        assert device_pool_key(SimpleNamespace(**{**base, field: value})) != key, field
    assert "enc-a" not in str(key)
