"""Switches that turn the two agent connection methods on and off at runtime.

Direct mode (the controller connecting out to devices) is always available. The two inbound
methods can each be closed completely from Settings:

* container agent: the `/agent/ws` WebSocket. Off = new connections are refused before the
  handshake and every connected agent is dropped.
* MQTT agent: the broker client plus the `/agent/poll`, `/heartbeat` and `/response` HTTP
  endpoints. Off = the controller disconnects from the broker (so registrations, heartbeats
  and responses are never read) and the HTTP endpoints answer 403.

The flags are kept in memory so the hot paths do not query the database, loaded from
`system_settings` at startup and updated when the settings are saved.
"""
from __future__ import annotations

import logging

from sqlalchemy import select

logger = logging.getLogger(__name__)

SETTING_CONTAINER_AGENT = "container_agent_enabled"
SETTING_MQTT_AGENT = "mqtt_agent_enabled"

# WebSocket close code sent to container agents while the method is off
WS_CLOSE_DISABLED = 4403
CONTAINER_DISABLED_REASON = "Container agent connections are disabled"
MQTT_DISABLED_REASON = "MQTT agent connections are disabled"


def parse_flag(value: str | None, default: bool = True) -> bool:
    """Stored settings are the strings "true"/"false"; anything else falls back to the default."""
    if value is None:
        return default
    value = value.strip().lower()
    if value in ("true", "false"):
        return value == "true"
    return default


class TransportState:
    def __init__(self):
        # Enabled until told otherwise, which matches deployments that predate the switches
        self.container_agent_enabled = True
        self.mqtt_agent_enabled = True

    async def load(self, session_maker) -> None:
        """Read both flags from the database (startup)."""
        from app.models import SystemSettings

        async with session_maker() as session:
            rows = await session.execute(
                select(SystemSettings).where(SystemSettings.key.in_([SETTING_CONTAINER_AGENT, SETTING_MQTT_AGENT]))
            )
            values = {row.key: row.value for row in rows.scalars()}
        self.container_agent_enabled = parse_flag(values.get(SETTING_CONTAINER_AGENT))
        self.mqtt_agent_enabled = parse_flag(values.get(SETTING_MQTT_AGENT))

    async def apply(self, container_agent: bool, mqtt_agent: bool) -> dict:
        """Make the running process match the flags. Returns what was done, for logging."""
        from app.core.agent_manager import agent_manager
        from app.core.mqtt_client import mqtt_client

        done = {"agents_disconnected": 0, "mqtt": "unchanged"}

        self.container_agent_enabled = container_agent
        if not container_agent:
            # Also when it was already off: nothing may stay connected
            done["agents_disconnected"] = await agent_manager.disconnect_all(
                WS_CLOSE_DISABLED, CONTAINER_DISABLED_REASON
            )

        self.mqtt_agent_enabled = mqtt_agent
        if mqtt_agent and not mqtt_client.running:
            await mqtt_client.start()
            done["mqtt"] = "started"
        elif not mqtt_agent and mqtt_client.running:
            await mqtt_client.stop()
            done["mqtt"] = "stopped"

        logger.info(
            f"Agent connection methods: container={'on' if container_agent else 'off'}, "
            f"mqtt={'on' if mqtt_agent else 'off'} ({done})"
        )
        return done


transports = TransportState()
