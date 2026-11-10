"""
MQTT Client for rosctl controller.
Handles communication with RouterOS agents via MQTT.
"""
import asyncio
import json
import logging
from datetime import datetime, timezone
from typing import Callable, Any
from contextlib import asynccontextmanager

import aiomqtt

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class MQTTClient:
    """Async MQTT client for agent communication."""

    def __init__(self):
        self._client: aiomqtt.Client | None = None
        self._connected = False
        self._message_handlers: dict[str, Callable] = {}
        self._pending_commands: dict[str, asyncio.Future] = {}
        self._task: asyncio.Task | None = None

    @property
    def connected(self) -> bool:
        return self._connected

    def register_handler(self, topic_pattern: str, handler: Callable):
        """Register a handler for a topic pattern."""
        self._message_handlers[topic_pattern] = handler

    @property
    def running(self) -> bool:
        """True while the client loop exists (connected or trying to reconnect)."""
        return self._task is not None and not self._task.done()

    async def start(self):
        """Start the MQTT client and message loop. Does nothing if it is already running."""
        if self.running:
            return
        self._task = asyncio.create_task(self._run())
        logger.info("MQTT client task started")

    async def stop(self):
        """Stop the MQTT client and disconnect from the broker."""
        if self._task:
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
            self._task = None
        self._connected = False
        self._client = None
        self._cancel_pending_commands()
        logger.info("MQTT client stopped")

    async def _run(self):
        """Main MQTT client loop with reconnection."""
        while True:
            try:
                async with aiomqtt.Client(
                    hostname=settings.mqtt_broker_host,
                    port=settings.mqtt_broker_port,
                    identifier=settings.mqtt_client_id,
                ) as client:
                    self._client = client
                    self._connected = True
                    logger.info(f"Connected to MQTT broker at {settings.mqtt_broker_host}:{settings.mqtt_broker_port}")

                    # Subscribe to agent topics
                    base = settings.mqtt_base_topic
                    await client.subscribe(f"{base}/+/pending/#")      # Pending device registrations
                    await client.subscribe(f"{base}/+/devices/+/status")   # Device status/heartbeats
                    await client.subscribe(f"{base}/+/devices/+/responses")  # Command responses

                    logger.info(f"Subscribed to {base}/+/pending/#, {base}/+/devices/+/status, {base}/+/devices/+/responses")

                    # Process messages
                    async for message in client.messages:
                        await self._handle_message(message)

            except aiomqtt.MqttError as e:
                self._connected = False
                self._cancel_pending_commands()
                logger.warning(f"MQTT connection lost: {e}. Reconnecting in 5s...")
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                self._cancel_pending_commands()
                break
            except Exception as e:
                self._connected = False
                self._cancel_pending_commands()
                logger.error(f"MQTT error: {e}. Reconnecting in 5s...")
                await asyncio.sleep(5)

    def _cancel_pending_commands(self):
        """Cancel all pending command futures on disconnect/reconnect."""
        for cmd_id, future in self._pending_commands.items():
            if not future.done():
                future.cancel()
        self._pending_commands.clear()

    async def _handle_message(self, message: aiomqtt.Message):
        """Route incoming messages to appropriate handlers."""
        topic = str(message.topic)
        payload = message.payload.decode() if message.payload else ""

        logger.debug(f"MQTT message: {topic} -> {payload[:200]}...")

        try:
            data = json.loads(payload) if payload else {}
        except json.JSONDecodeError:
            logger.warning(f"Invalid JSON on topic {topic}: {payload[:100]}")
            data = {"raw": payload}

        # Route to handlers
        for pattern, handler in self._message_handlers.items():
            if self._topic_matches(topic, pattern):
                try:
                    await handler(topic, data)
                except Exception as e:
                    logger.error(f"Handler error for {topic}: {e}")

        # Check for command responses
        if "/responses" in topic and "id" in data:
            cmd_id = data["id"]
            if cmd_id in self._pending_commands:
                self._pending_commands[cmd_id].set_result(data)

    def _topic_matches(self, topic: str, pattern: str) -> bool:
        """Simple topic pattern matching with + and # wildcards."""
        topic_parts = topic.split("/")
        pattern_parts = pattern.split("/")

        for i, p in enumerate(pattern_parts):
            if p == "#":
                return True
            if i >= len(topic_parts):
                return False
            if p != "+" and p != topic_parts[i]:
                return False

        return len(topic_parts) == len(pattern_parts)

    async def publish(self, topic: str, payload: dict, qos: int = 1, retain: bool = False):
        """Publish a message to a topic."""
        if not self._client or not self._connected:
            raise RuntimeError("MQTT client not connected")

        message = json.dumps(payload)
        await self._client.publish(topic, message, qos=qos, retain=retain)
        logger.debug(f"Published to {topic}: {message[:200]}...")

    async def send_command(
        self,
        org_id: str,
        device_id: str,
        command: str,
        command_type: str = "cli",
        timeout: float = 30.0
    ) -> dict:
        """Send a command to a device and wait for response."""
        import uuid

        cmd_id = str(uuid.uuid4())[:8]
        topic = f"{settings.mqtt_base_topic}/{org_id}/devices/{device_id}/commands"

        payload = {
            "id": cmd_id,
            "type": command_type,
            "command": command,
            "ts": datetime.now(timezone.utc).isoformat()
        }

        # Create future for response
        future: asyncio.Future = asyncio.Future()
        self._pending_commands[cmd_id] = future

        try:
            await self.publish(topic, payload)
            logger.info(f"Sent command {cmd_id} to {device_id}: {command[:50]}...")

            # Wait for response with timeout
            result = await asyncio.wait_for(future, timeout=timeout)
            return result
        except asyncio.TimeoutError:
            logger.warning(f"Command {cmd_id} timed out after {timeout}s")
            return {"id": cmd_id, "success": False, "error": "Command timed out"}
        finally:
            self._pending_commands.pop(cmd_id, None)


# Global instance
mqtt_client = MQTTClient()


async def get_mqtt_client() -> MQTTClient:
    """Dependency for getting the MQTT client."""
    return mqtt_client
