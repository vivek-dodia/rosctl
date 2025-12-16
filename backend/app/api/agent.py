"""
Agent API - HTTP endpoints for agent devices to poll commands and submit responses.
These endpoints are called by RouterOS devices using /tool/fetch.
"""
import logging
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Device, DeviceCommand, CommandStatus

router = APIRouter()
logger = logging.getLogger(__name__)


class CommandResponse(BaseModel):
    """Command to be executed by agent."""
    id: str
    type: str
    command: str
    timeout: int


class CommandResultSubmit(BaseModel):
    """Result submitted by agent after executing command."""
    id: str
    success: bool
    output: str | None = None
    error: str | None = None


class HeartbeatData(BaseModel):
    """Rich heartbeat data from agent."""
    serial: str
    identity: str | None = None
    uptime: str | None = None
    cpu_load: int | None = None
    memory_used: int | None = None
    memory_total: int | None = None
    disk_used: int | None = None
    disk_total: int | None = None
    version: str | None = None
    board: str | None = None
    architecture: str | None = None
    interfaces: list[dict] | None = None


DB = Annotated[AsyncSession, Depends(get_db)]


@router.get("/poll/{serial}", response_class=PlainTextResponse)
async def poll_commands(
    serial: str,
    db: DB,
    token: str = Query(None, description="Device token for authentication"),
):
    """
    Agent polls for pending commands.
    Returns the next pending command or empty response.

    Called by RouterOS: /tool/fetch url="https://rosctl/api/v1/agent/poll/SERIAL?token=xxx"
    """
    # Find device by serial
    result = await db.execute(
        select(Device).where(
            and_(
                Device.serial == serial,
                Device.connection_mode == "agent"
            )
        )
    )
    device = result.scalar_one_or_none()

    if not device:
        logger.warning(f"Unknown device polling: {serial}")
        raise HTTPException(status_code=404, detail="Device not found")

    # Optional: Verify device token
    if device.device_token and token != device.device_token:
        logger.warning(f"Invalid token for device {serial}")
        raise HTTPException(status_code=401, detail="Invalid token")

    # Update last_seen
    device.last_seen = datetime.now(timezone.utc)
    device.status = "online"

    # Get next pending command for this device
    cmd_result = await db.execute(
        select(DeviceCommand).where(
            and_(
                DeviceCommand.serial == serial,
                DeviceCommand.status == CommandStatus.PENDING.value
            )
        ).order_by(DeviceCommand.created_at.asc()).limit(1)
    )
    command = cmd_result.scalar_one_or_none()

    if not command:
        await db.commit()
        # Return empty - no pending commands
        # RouterOS /tool/fetch will get empty body
        return ""

    # Mark as delivered
    command.status = CommandStatus.DELIVERED.value
    command.delivered_at = datetime.now(timezone.utc)
    await db.commit()

    logger.info(f"Delivering command {command.command_id} to device {serial}")

    # Return command for agent to execute
    # Format: simple text that RouterOS can parse
    # Format: CMD_ID|TYPE|COMMAND
    return f"{command.command_id}|{command.command_type}|{command.command}"


@router.post("/heartbeat/{serial}")
async def submit_heartbeat(
    serial: str,
    data: HeartbeatData,
    db: DB,
    token: str = Query(None),
):
    """
    Agent submits rich heartbeat data.
    Alternative to MQTT heartbeat for HTTP-only setups.
    """
    result = await db.execute(
        select(Device).where(
            and_(
                Device.serial == serial,
                Device.connection_mode == "agent"
            )
        )
    )
    device = result.scalar_one_or_none()

    if not device:
        raise HTTPException(status_code=404, detail="Device not found")

    # Update device info
    device.last_seen = datetime.now(timezone.utc)
    device.status = "online"

    if data.identity:
        device.identity = data.identity
    if data.version:
        device.version = data.version
    if data.board:
        device.board = data.board
    if data.architecture:
        device.architecture = data.architecture

    # Store metrics in agent_metrics JSON field
    device.agent_metrics = {
        "uptime": data.uptime,
        "cpu_load": data.cpu_load,
        "memory_used": data.memory_used,
        "memory_total": data.memory_total,
        "disk_used": data.disk_used,
        "disk_total": data.disk_total,
        "interfaces": data.interfaces,
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

    await db.commit()

    return {"status": "ok"}


@router.post("/response/{serial}")
async def submit_response(
    serial: str,
    data: CommandResultSubmit,
    db: DB,
    token: str = Query(None),
):
    """
    Agent submits command execution result.
    Alternative to MQTT response for HTTP-only setups.
    """
    # Find the command
    result = await db.execute(
        select(DeviceCommand).where(
            and_(
                DeviceCommand.command_id == data.id,
                DeviceCommand.serial == serial
            )
        )
    )
    command = result.scalar_one_or_none()

    if not command:
        raise HTTPException(status_code=404, detail="Command not found")

    # Update command with result
    command.status = CommandStatus.COMPLETED.value if data.success else CommandStatus.FAILED.value
    command.output = data.output
    command.error = data.error
    command.completed_at = datetime.now(timezone.utc)

    await db.commit()

    logger.info(f"Command {data.id} completed: success={data.success}")

    return {"status": "ok"}
