"""
MQTT message handlers for rosctl.
Processes incoming messages from agents.
"""
import logging
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session_maker
from app.models import Device, PendingDevice, EnrollmentKey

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
                # TODO: Publish adoption confirmation so agent knows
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
    Handle command response from device.
    Topic format: rosctl/{org_id}/devices/{device_id}/responses

    Response is handled by mqtt_client._handle_message which
    routes to pending command futures.
    """
    cmd_id = data.get("id")
    success = data.get("success", False)

    logger.info(f"Command response {cmd_id}: success={success}")
    # Actual response routing is handled in mqtt_client._handle_message


def register_handlers(mqtt_client):
    """Register all message handlers with the MQTT client."""
    mqtt_client.register_handler("rosctl/+/pending/#", handle_pending_registration)
    mqtt_client.register_handler("rosctl/+/devices/+/status", handle_device_status)
    mqtt_client.register_handler("rosctl/+/devices/+/responses", handle_command_response)
    logger.info("MQTT handlers registered")
