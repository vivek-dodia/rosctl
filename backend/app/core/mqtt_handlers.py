"""
MQTT message handlers for rosctl.
Processes incoming messages from agents.
"""
import json
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session_maker
from app.models import Device, PendingDevice, EnrollmentKey, DeviceCommand, CommandStatus
from app.core.mqtt_client import mqtt_client
from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)


async def handle_pending_registration(topic: str, data: dict):
    """
    Handle device registration request from pending topic.
    Topic format: rosctl/{org_id}/pending/{serial}
    """
    parts = topic.split("/")
    if len(parts) < 4:
        logger.warning(f"Invalid pending topic format: {topic}")
        return

    org_id = parts[1]
    serial = parts[3]

    enrollment_key = data.get("enrollment_key")
    system_info = data.get("system", {})

    if not enrollment_key:
        logger.warning(f"No enrollment key in registration from {serial}")
        return

    logger.info(f"Processing registration for device {serial} with key {enrollment_key[:16]}...")

    async with async_session_maker() as db:
        # Validate enrollment key
        result = await db.execute(
            select(EnrollmentKey).where(EnrollmentKey.key == enrollment_key)
        )
        key = result.scalar_one_or_none()

        if not key:
            logger.warning(f"Invalid enrollment key from device {serial}")
            return

        if key.expires_at and key.expires_at < datetime.now(timezone.utc):
            logger.warning(f"Expired enrollment key from device {serial}")
            return

        if key.max_uses and key.uses >= key.max_uses:
            logger.warning(f"Enrollment key usage limit reached for device {serial}")
            return

        # Check if already pending
        result = await db.execute(
            select(PendingDevice).where(PendingDevice.serial == serial)
        )
        existing = result.scalar_one_or_none()

        if existing:
            # Update existing pending device
            existing.last_seen = datetime.now(timezone.utc)
            existing.board = system_info.get("board")
            existing.version = system_info.get("version")
            existing.identity = system_info.get("identity")
            existing.architecture = system_info.get("architecture")
            existing.payload = data
            logger.info(f"Updated pending device {serial}")
        else:
            # Check if already adopted
            result = await db.execute(
                select(Device).where(Device.serial == serial)
            )
            adopted = result.scalar_one_or_none()

            if adopted:
                # Device already adopted - update last_seen and publish adoption confirmation
                adopted.last_seen = datetime.now(timezone.utc)
                adopted.status = "online"
                if system_info:
                    adopted.agent_metrics = system_info
                logger.info(f"Already adopted device {serial} re-registered, updating status")

                # Publish adoption confirmation so agent knows it's still adopted
                adoption_topic = f"rosctl/{adopted.org_id}/devices/{serial}/adoption"
                adoption_payload = json.dumps({
                    "device_id": str(adopted.uuid),
                    "adopted": True,
                    "name": adopted.name,
                })
                try:
                    await mqtt_client.publish(adoption_topic, adoption_payload, qos=1)
                    logger.debug(f"Published re-adoption confirmation to {adoption_topic}")
                except Exception as e:
                    logger.warning(f"Failed to publish re-adoption confirmation: {e}")
            else:
                # Create new pending device
                pending = PendingDevice(
                    serial=serial,
                    enrollment_key=enrollment_key,
                    org_id=key.org_id,
                    board=system_info.get("board"),
                    version=system_info.get("version"),
                    identity=system_info.get("identity"),
                    architecture=system_info.get("architecture"),
                    payload=data,
                )
                db.add(pending)
                logger.info(f"Created pending device {serial}")
                await system_logger.info(
                    category="agent",
                    message="New device registration via MQTT",
                    details={
                        "serial": serial,
                        "board": system_info.get("board"),
                        "version": system_info.get("version"),
                        "org_id": key.org_id,
                    },
                )

        await db.commit()


async def handle_device_status(topic: str, data: dict):
    """
    Handle heartbeat/status message from adopted device.
    Topic format: rosctl/{org_id}/devices/{device_id}/status
    """
    parts = topic.split("/")
    if len(parts) < 5:
        logger.warning(f"Invalid status topic format: {topic}")
        return

    org_id = parts[1]
    device_id = parts[3]

    system_info = data.get("system", {})
    serial = system_info.get("serial")

    logger.debug(f"Heartbeat from device {device_id} (serial: {serial})")

    async with async_session_maker() as db:
        # Find device by mqtt_client_id first, then by serial if provided
        if serial:
            query = select(Device).where(
                (Device.serial == serial) | (Device.mqtt_client_id == device_id)
            )
        else:
            # When serial is not in payload, only match by mqtt_client_id
            query = select(Device).where(Device.mqtt_client_id == device_id)
        result = await db.execute(query)
        device = result.scalar_one_or_none()

        if not device:
            logger.debug(f"Unknown device in heartbeat: {device_id}/{serial}")
            return

        # Update device status
        device.last_seen = datetime.now(timezone.utc)
        device.status = "online"
        if system_info:
            # Add timestamp to metrics for UI display
            system_info["updated_at"] = datetime.now(timezone.utc).isoformat()
            device.agent_metrics = system_info
            # Update device info if changed
            if system_info.get("version"):
                device.version = system_info.get("version")
            if system_info.get("identity"):
                device.identity = system_info.get("identity")

        await db.commit()
        logger.debug(f"Updated device {device.id} status to online")


async def handle_command_response(topic: str, data: dict):
    """
    Handle command response from device via MQTT.
    Topic format: rosctl/{org_id}/devices/{device_id}/responses

    Updates the DeviceCommand record in the database with the result.
    This allows agents to respond via MQTT instead of HTTP POST.
    """
    import json

    cmd_id = data.get("id")
    success = data.get("success", False)
    output = data.get("output")
    error = data.get("error")

    # For fetch commands, output is already a JSON array/object
    # Convert to string for storage in Text field
    if output is not None and not isinstance(output, str):
        output = json.dumps(output)

    if not cmd_id:
        logger.warning("Command response missing 'id' field")
        return

    logger.info(f"Command response {cmd_id}: success={success}")

    async with async_session_maker() as db:
        # Find command by command_id
        result = await db.execute(
            select(DeviceCommand).where(DeviceCommand.command_id == cmd_id)
        )
        command = result.scalar_one_or_none()

        if not command:
            logger.warning(f"Command {cmd_id} not found in database")
            return

        # Update command with result
        command.status = CommandStatus.COMPLETED.value if success else CommandStatus.FAILED.value
        command.output = output
        command.error = error
        command.completed_at = datetime.now(timezone.utc)

        # Also update device status
        device_result = await db.execute(
            select(Device).where(Device.serial == command.serial)
        )
        device = device_result.scalar_one_or_none()
        if device:
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)

        await db.commit()
        logger.info(f"Command {cmd_id} updated: status={command.status}")


def register_handlers(mqtt_client):
    """Register all message handlers with the MQTT client."""
    mqtt_client.register_handler("rosctl/+/pending/#", handle_pending_registration)
    mqtt_client.register_handler("rosctl/+/devices/+/status", handle_device_status)
    mqtt_client.register_handler("rosctl/+/devices/+/responses", handle_command_response)
    logger.info("MQTT handlers registered")
