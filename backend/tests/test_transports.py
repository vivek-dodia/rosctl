"""Switching the container-agent and MQTT-agent connection methods off and on."""
import asyncio
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.core import transports as transports_module
from app.core.agent_manager import AgentConnection, AgentManager
from app.core.mqtt_client import MQTTClient
from app.core.transports import WS_CLOSE_DISABLED, TransportState, parse_flag, transports
from app.database import get_db
from app.main import app


@pytest.fixture(autouse=True)
def restore_flags():
    yield
    transports.container_agent_enabled = True
    transports.mqtt_agent_enabled = True
    app.dependency_overrides.clear()


def test_parse_flag():
    assert parse_flag("true") is True and parse_flag(" FALSE ") is False
    # Missing or garbage values keep the method on, as before the switches existed
    assert parse_flag(None) is True and parse_flag("") is True and parse_flag("maybe") is True
    assert parse_flag(None, default=False) is False


def test_both_methods_default_to_enabled():
    state = TransportState()
    assert state.container_agent_enabled and state.mqtt_agent_enabled


class FakeSocket:
    def __init__(self, fail=False):
        self.closed_with = None
        self.fail = fail

    async def close(self, code=1000, reason=""):
        if self.fail:
            raise RuntimeError("already closed")
        self.closed_with = (code, reason)


def test_disconnect_all_closes_every_agent_socket():
    async def run():
        manager = AgentManager()
        sockets = [FakeSocket(), FakeSocket(fail=True), FakeSocket()]
        for i, socket in enumerate(sockets):
            manager._agents[f"S{i}"] = AgentConnection(websocket=socket, serial=f"S{i}")
        closed = await manager.disconnect_all(WS_CLOSE_DISABLED, "disabled")
        return closed, sockets

    closed, sockets = asyncio.run(run())
    assert closed == 2  # the socket that was already gone is not counted and does not abort the rest
    assert sockets[0].closed_with == (WS_CLOSE_DISABLED, "disabled")
    assert sockets[2].closed_with == (WS_CLOSE_DISABLED, "disabled")


def test_mqtt_client_start_and_stop_are_idempotent():
    async def run():
        client = MQTTClient()
        started = []

        async def fake_run():
            started.append(1)
            await asyncio.sleep(3600)

        client._run = fake_run
        assert not client.running
        await client.start()
        await client.start()          # second start must not spawn a second loop
        await asyncio.sleep(0)
        running_after_start = client.running
        await client.stop()
        await client.stop()
        return len(started), running_after_start, client.running, client.connected

    assert asyncio.run(run()) == (1, True, False, False)


def test_apply_stops_and_starts_the_running_process(monkeypatch):
    calls = []

    class FakeMqtt:
        running = True

        async def start(self):
            calls.append("mqtt start")
            self.running = True

        async def stop(self):
            calls.append("mqtt stop")
            self.running = False

    class FakeManager:
        async def disconnect_all(self, code, reason):
            calls.append(("disconnect", code))
            return 3

    import app.core.agent_manager as agent_manager_module
    import app.core.mqtt_client as mqtt_client_module
    monkeypatch.setattr(mqtt_client_module, "mqtt_client", FakeMqtt())
    monkeypatch.setattr(agent_manager_module, "agent_manager", FakeManager())

    state = TransportState()
    done = asyncio.run(state.apply(container_agent=False, mqtt_agent=False))
    assert calls == [("disconnect", WS_CLOSE_DISABLED), "mqtt stop"]
    assert done == {"agents_disconnected": 3, "mqtt": "stopped"}
    assert not state.container_agent_enabled and not state.mqtt_agent_enabled

    calls.clear()
    done = asyncio.run(state.apply(container_agent=True, mqtt_agent=True))
    assert calls == ["mqtt start"] and done == {"agents_disconnected": 0, "mqtt": "started"}

    calls.clear()
    asyncio.run(state.apply(container_agent=True, mqtt_agent=True))
    assert calls == []  # nothing to do when the process already matches


# -- through the app -----------------------------------------------------------

class StubSession:
    def __init__(self, row):
        self.row = row

    async def execute(self, *args, **kwargs):
        row = self.row
        return SimpleNamespace(scalar_one_or_none=lambda: row)

    async def commit(self):
        pass

    async def close(self):
        pass


@pytest.fixture
def client():
    device = SimpleNamespace(
        id=7, serial="HEX0001", connection_mode="agent", device_token="right", status="offline",
        last_seen=None, identity=None, version=None, board=None, architecture=None, agent_metrics=None,
    )

    async def stub_db():
        yield StubSession(device)

    app.dependency_overrides[get_db] = stub_db
    return TestClient(app)


def test_container_agent_socket_is_refused_when_disabled(client):
    transports.container_agent_enabled = False
    with pytest.raises(WebSocketDisconnect) as refused:
        # A valid-looking token makes no difference: the method itself is closed
        with client.websocket_connect("/api/v1/agent/ws?device_token=right"):
            pass
    assert refused.value.code == WS_CLOSE_DISABLED


def test_mqtt_agent_http_endpoints_answer_403_when_disabled(client):
    transports.mqtt_agent_enabled = False
    token = {"token": "right"}
    responses = [
        client.get("/api/v1/agent/poll/HEX0001", params=token),
        client.post("/api/v1/agent/heartbeat/HEX0001", params=token, json={"serial": "HEX0001"}),
        client.post("/api/v1/agent/response/HEX0001", params=token, json={"id": "c1", "success": True}),
    ]
    assert [r.status_code for r in responses] == [403, 403, 403]
    assert "disabled" in responses[0].json()["detail"]


def test_mqtt_agent_http_endpoints_work_again_when_enabled(client):
    transports.mqtt_agent_enabled = False
    assert client.post("/api/v1/agent/heartbeat/HEX0001", params={"token": "right"},
                       json={"serial": "HEX0001"}).status_code == 403
    transports.mqtt_agent_enabled = True
    assert client.post("/api/v1/agent/heartbeat/HEX0001", params={"token": "right"},
                       json={"serial": "HEX0001"}).status_code == 200


def test_the_two_switches_are_independent(client):
    transports.container_agent_enabled = False
    assert client.post("/api/v1/agent/heartbeat/HEX0001", params={"token": "right"},
                       json={"serial": "HEX0001"}).status_code == 200
    assert transports_module.transports is transports
