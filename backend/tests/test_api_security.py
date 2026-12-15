"""Authentication and authorization wiring, exercised through the real ASGI app.

No database: `get_db` is replaced by a stub session that hands back canned rows, and the
current user is injected where a test needs one. What is under test is which requests
are let through, not what the handlers do afterwards.
"""
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api.agent import device_token_valid
from app.api.deps import get_current_user
from app.database import get_db
from app.main import app
from app.models import User
from app.models.permission_set import PermissionSet

# Reachable without a user session, on purpose. Everything else must answer 401.
PUBLIC_ROUTES = {
    ("GET", "/"),
    ("GET", "/health"),
    ("GET", "/api/v1/version"),
    ("POST", "/api/v1/auth/login"),
    # Device-side endpoints: authenticated by the per-device token, not a user session
    ("GET", "/api/v1/agent/poll/{serial}"),
    ("POST", "/api/v1/agent/heartbeat/{serial}"),
    ("POST", "/api/v1/agent/response/{serial}"),
    # Pre-adoption key check: rate limited, read-only
    ("POST", "/api/v1/enrollment/validate"),
}


class StubResult:
    def __init__(self, row):
        self._row = row

    def scalar_one_or_none(self):
        return self._row

    def scalar_one(self):
        return self._row

    def scalars(self):
        return self

    def all(self):
        return [] if self._row is None else [self._row]


class StubSession:
    """Every query returns the same row (or none)."""

    def __init__(self, row=None):
        self.row = row
        self.commits = 0

    async def execute(self, *args, **kwargs):
        return StubResult(self.row)

    async def commit(self):
        self.commits += 1

    async def close(self):
        pass

    def add(self, obj):
        pass


@pytest.fixture
def client():
    """Test client with a stub database; lifespan (schedulers, MQTT) is not started."""
    session = StubSession()

    async def stub_db():
        yield session

    app.dependency_overrides[get_db] = stub_db
    test_client = TestClient(app)
    test_client.session = session
    yield test_client
    app.dependency_overrides.clear()


def login_as(user):
    async def current_user():
        return user
    app.dependency_overrides[get_current_user] = current_user


def make_user(role, actions=None):
    user = User(id=1, username=f"test-{role}", role=role, is_active=True)
    if actions is not None:
        user.permission_set = PermissionSet(id=1, name="limited", actions=list(actions))
    return user


def make_device(**overrides):
    values = dict(
        id=7, name="sw01", host="192.0.2.10", serial="HEX0001", identity="sw01",
        connection_mode="direct", staging_enabled=False, device_token=None,
    )
    values.update(overrides)
    return SimpleNamespace(**values)


# -- every route needs a session unless explicitly public ---------------------

def all_operations():
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            if method.upper() in {"GET", "POST", "PUT", "PATCH", "DELETE"}:
                yield method.upper(), path


def test_every_route_requires_authentication_unless_listed_public(client):
    open_routes = []
    for method, path in all_operations():
        if (method, path) in PUBLIC_ROUTES:
            continue
        url = path
        for name in ("device_id", "backup_id", "change_id", "key_id", "user_id", "site_id",
                     "credential_id", "set_id", "prefix_id", "lease_id", "permission_set_id",
                     "unit_id", "contact_id", "call_id", "ticket_id"):
            url = url.replace("{" + name + "}", "1")
        while "{" in url:  # any remaining string parameter
            start, end = url.index("{"), url.index("}")
            url = url[:start] + "x" + url[end + 1:]
        response = client.request(method, url, json={})
        if response.status_code != 401:
            open_routes.append(f"{method} {path} -> {response.status_code}")
    assert open_routes == [], "routes reachable without authentication:\n" + "\n".join(open_routes)


def test_public_list_has_no_stale_entries():
    assert PUBLIC_ROUTES <= set(all_operations())


# -- agent relay: was open to anyone -----------------------------------------

def test_agent_relay_rejects_anonymous_and_viewers(client):
    assert client.get("/api/v1/agent/ws/status").status_code == 401
    assert client.post("/api/v1/agent/ws/send/HEX0001", params={"command": "/system/reboot"}).status_code == 401
    login_as(make_user("viewer"))
    assert client.get("/api/v1/agent/ws/status").status_code == 403
    assert client.post("/api/v1/agent/ws/send/HEX0001", params={"command": "/system/reboot"}).status_code == 403


def test_agent_relay_admin_passes_the_guard_and_command_types_are_limited(client):
    login_as(make_user("admin"))
    assert client.get("/api/v1/agent/ws/status").json() == {"connected_count": 0, "connected_serials": []}
    bad = client.post("/api/v1/agent/ws/send/HEX0001", params={"command": "x", "command_type": "script"})
    assert bad.status_code == 400
    # Allowed type, but no such agent is connected
    assert client.post("/api/v1/agent/ws/send/HEX0001", params={"command": "/interface"}).status_code == 404


# -- device-side endpoints: token is now mandatory ---------------------------

def test_device_token_comparison():
    assert device_token_valid("abc123", "abc123")
    assert not device_token_valid("abc123", "abc124")
    assert not device_token_valid("abc123", None)
    assert not device_token_valid("abc123", "")
    assert not device_token_valid(None, None)      # device without a token never authenticates
    assert not device_token_valid(None, "abc123")
    assert not device_token_valid("", "")


@pytest.mark.parametrize("token", [None, "wrong"])
def test_heartbeat_and_response_reject_missing_or_wrong_token(client, token):
    client.session.row = make_device(connection_mode="agent", device_token="right")
    params = {"token": token} if token else {}
    assert client.post("/api/v1/agent/heartbeat/HEX0001", params=params, json={"serial": "HEX0001"}).status_code == 401
    body = {"id": "c1", "success": True}
    assert client.post("/api/v1/agent/response/HEX0001", params=params, json=body).status_code == 401
    assert client.get("/api/v1/agent/poll/HEX0001", params=params).status_code == 401
    assert client.session.commits == 0


def test_device_without_a_token_cannot_use_device_endpoints(client):
    client.session.row = make_device(connection_mode="agent", device_token=None)
    assert client.post("/api/v1/agent/heartbeat/HEX0001", json={"serial": "HEX0001"}).status_code == 401
    assert client.get("/api/v1/agent/poll/HEX0001").status_code == 401


def test_heartbeat_with_the_right_token_is_accepted(client):
    device = make_device(connection_mode="agent", device_token="right", board=None, last_seen=None,
                         status="offline", version=None, architecture=None, agent_metrics=None)
    client.session.row = device
    response = client.post("/api/v1/agent/heartbeat/HEX0001", params={"token": "right"}, json={"serial": "HEX0001", "identity": "sw01"})
    assert response.status_code == 200
    assert device.status == "online" and client.session.commits == 1


# -- MAC vendor: lookups need a session, the IEEE download needs admin --------

def test_mac_vendor_guards(client):
    assert client.get("/api/v1/mac-vendor/lookup", params={"mac": "02:00:00:00:00:01"}).status_code == 401
    assert client.post("/api/v1/mac-vendor/update").status_code == 401
    login_as(make_user("viewer"))
    assert client.get("/api/v1/mac-vendor/lookup", params={"mac": "02:00:00:00:00:01"}).status_code == 200
    assert client.post("/api/v1/mac-vendor/update").status_code == 403


# -- /resource: permissions and staging are enforced by the server -----------

VLAN_ADD = {"resource": "/interface/vlan", "action": "add", "data": {"name": "v10", "vlan-id": "10"}}


def test_viewer_cannot_write_a_resource(client):
    client.session.row = make_device()
    login_as(make_user("viewer"))
    response = client.post("/api/v1/devices/7/resource", json=VLAN_ADD)
    assert response.status_code == 403 and "vlans:write" in response.json()["detail"]


def test_permission_set_limits_writes_to_its_actions(client):
    # Agent mode stops the handler right after the guards, before any network access
    client.session.row = make_device(connection_mode="agent")
    login_as(make_user("admin", actions=["vlans:write"]))
    allowed = client.post("/api/v1/devices/7/resource", json=VLAN_ADD)
    assert allowed.status_code == 200 and "agent mode" in allowed.json()["error"]
    firewall = {"resource": "/ip/firewall/filter", "action": "remove", "id": "*1"}
    denied = client.post("/api/v1/devices/7/resource", json=firewall)
    assert denied.status_code == 403 and "ip-firewall:write" in denied.json()["detail"]


def test_direct_write_is_refused_while_staging_is_on(client):
    client.session.row = make_device(staging_enabled=True)
    for role in ("admin", "superuser"):
        login_as(make_user(role))
        response = client.post("/api/v1/devices/7/resource", json=VLAN_ADD)
        assert response.status_code == 409, role
        assert "stage the change" in response.json()["detail"]


def test_staging_a_change_needs_the_same_permission(client):
    client.session.row = make_device(staging_enabled=True)
    change = {"resource": "/interface/vlan", "action": "add", "data": {"name": "v10"}}
    login_as(make_user("viewer"))
    assert client.post("/api/v1/devices/7/staging/changes", json=change).status_code == 403
    login_as(make_user("admin", actions=["bridge:write"]))
    assert client.post("/api/v1/devices/7/staging/changes", json=change).status_code == 403
    unknown = {"resource": "/system/reset-configuration", "action": "add", "data": {}}
    login_as(make_user("superuser"))
    assert client.post("/api/v1/devices/7/staging/changes", json=unknown).status_code == 400


# -- passwords ---------------------------------------------------------------

def test_new_passwords_need_eight_characters():
    from pydantic import ValidationError

    from app.schemas.user import MIN_PASSWORD_LENGTH, UserCreate, UserUpdate

    assert MIN_PASSWORD_LENGTH >= 8
    with pytest.raises(ValidationError):
        UserCreate(username="someone", password="short77")
    with pytest.raises(ValidationError):
        UserUpdate(password="short77")
    assert UserCreate(username="someone", password="long-enough").password == "long-enough"
