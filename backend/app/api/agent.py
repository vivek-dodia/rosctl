"""
Agent API - HTTP and WebSocket endpoints for agent devices.
- HTTP endpoints: For MQTT-based agents using /tool/fetch polling
- WebSocket endpoint: For container agents with persistent connections
"""
import json
import logging
import secrets
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import CurrentAdmin
from app.database import get_db, async_session_maker
from app.models import Device, DeviceCommand, CommandStatus, PendingDevice, EnrollmentKey, ConnectionMode
from app.core.agent_manager import agent_manager
from app.core.device_roles import apply_inferred_role
from app.core.rate_limiter import ws_rate_limiter

from app.core.system_logger import system_logger
from app.core.transports import (
    CONTAINER_DISABLED_REASON, MQTT_DISABLED_REASON, WS_CLOSE_DISABLED, transports,
)

router = APIRouter()
logger = logging.getLogger(__name__)

# Maximum WebSocket message size (64KB) - prevents memory exhaustion attacks
MAX_WS_MESSAGE_SIZE = 64 * 1024  # 64KB


async def receive_json_safe(websocket: WebSocket) -> dict | None:
    """Receive JSON from WebSocket with size limit check.

    Returns None if message is too large or invalid JSON.
    """
    data = await websocket.receive_text()
    if len(data) > MAX_WS_MESSAGE_SIZE:
        logger.warning(f"WebSocket message too large: {len(data)} bytes")
        return None
    try:
        return json.loads(data)
    except json.JSONDecodeError:
        logger.warning("Invalid JSON received on WebSocket")
        return None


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

# Command types the admin relay endpoint may send to a container agent
RELAY_COMMAND_TYPES = ("fetch", "exec")


def device_token_valid(expected: str | None, presented: str | None) -> bool:
    """True only when the device has a token and the caller presented the same one.

    A device without a token cannot authenticate at all: every adopted agent is issued one,
    so a missing token means the row was never adopted through the agent flow.
    """
    if not expected or not presented:
        return False
    return secrets.compare_digest(expected.encode(), presented.encode())


def require_mqtt_agent_enabled() -> None:
    """Guard for the device-side HTTP endpoints, which only the MQTT script agent uses."""
    if not transports.mqtt_agent_enabled:
        raise HTTPException(status_code=403, detail=MQTT_DISABLED_REASON)


def require_device_token(device: Device, token: str | None) -> None:
    if not device_token_valid(device.device_token, token):
        logger.warning(f"Rejected agent request for {device.serial}: missing or invalid device token")
        raise HTTPException(status_code=401, detail="Invalid token")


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
    require_mqtt_agent_enabled()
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

    require_device_token(device, token)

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
    require_mqtt_agent_enabled()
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

    require_device_token(device, token)

    # Update device info
    device.last_seen = datetime.now(timezone.utc)
    device.status = "online"

    if data.identity:
        device.identity = data.identity
    if data.version:
        device.version = data.version
    if data.board:
        device.board = data.board
        apply_inferred_role(device)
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
    require_mqtt_agent_enabled()
    device = (await db.execute(
        select(Device).where(and_(Device.serial == serial, Device.connection_mode == "agent"))
    )).scalar_one_or_none()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")
    require_device_token(device, token)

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


# ============== WebSocket Endpoint for Container Agents ==============

@router.websocket("/ws")
async def agent_websocket(
    websocket: WebSocket,
    enrollment_key: str = Query(default=None),
    device_token: str = Query(default=None),
):
    """
    WebSocket endpoint for container agents.

    Authentication:
    - New devices: Connect with ?enrollment_key=xxx
    - Adopted devices: Connect with ?device_token=xxx

    Messages from agent:
    - {"type": "register", "payload": {...}}  - Initial registration
    - {"type": "heartbeat", "payload": {...}}  - Periodic heartbeat
    - {"type": "response", "id": "...", "payload": {...}}  - Command response

    Messages to agent:
    - {"type": "adopted", "payload": {"device_token": "...", "device_id": ...}}
    - {"type": "command", "payload": {"id": "...", "command": "..."}}
    - {"type": "fetch", "payload": {"id": "...", "resource": "..."}}
    """
    # Method switched off in Settings: refuse before the handshake, whatever the credentials
    if not transports.container_agent_enabled:
        await websocket.close(code=WS_CLOSE_DISABLED, reason=CONTAINER_DISABLED_REASON)
        return

    # Check rate limit before accepting connection
    allowed, reason = await ws_rate_limiter.check_rate_limit(websocket)
    if not allowed:
        await websocket.close(code=4029, reason=f"Rate limit exceeded: {reason}")
        return

    # Validate auth params
    if not enrollment_key and not device_token:
        await websocket.close(code=4001, reason="Missing enrollment_key or device_token")
        return

    await websocket.accept()
    logger.info(f"Agent WebSocket connected (token={bool(device_token)}, key={bool(enrollment_key)})")

    agent_serial = None
    agent = None  # this handler's AgentConnection once registered; used to make cleanup race-safe

    try:
        # Wait for registration message
        data = await receive_json_safe(websocket)

        if data is None:
            await websocket.close(code=4001, reason="Invalid or oversized message")
            return

        if data.get("type") != "register":
            await websocket.close(code=4002, reason="Expected register message")
            return

        payload = data.get("payload", {})
        agent_serial = payload.get("serial")

        if not agent_serial:
            await websocket.close(code=4003, reason="Missing serial in registration")
            return

        async with async_session_maker() as db:
            # Check if device is already adopted
            if device_token:
                result = await db.execute(
                    select(Device).where(
                        and_(
                            Device.device_token == device_token,
                            Device.connection_mode == ConnectionMode.AGENT.value
                        )
                    )
                )
                device = result.scalar_one_or_none()

                if not device:
                    await websocket.close(code=4004, reason="Invalid device token")
                    return

                if device.serial != agent_serial:
                    await websocket.close(code=4005, reason="Serial mismatch")
                    return

                # Update device status
                device.last_seen = datetime.now(timezone.utc)
                device.status = "online"
                device.agent_metrics = {
                    "connection_type": "websocket",
                    "agent_version": payload.get("agent_version"),
                    "connected_at": datetime.now(timezone.utc).isoformat(),
                }
                await db.commit()

                # Register with agent manager
                # Remove keys that we pass explicitly to avoid duplicate keyword arguments
                registration_info = {k: v for k, v in payload.items()
                                    if k not in ('enrollment_key', 'device_token', 'serial')}
                agent = await agent_manager.register_agent(
                    websocket=websocket,
                    serial=agent_serial,
                    device_token=device_token,
                    **registration_info
                )
                agent.device_id = device.id
                agent.adopted = True

                logger.info(f"Adopted agent connected: {agent_serial} (device_id={device.id})")
                await system_logger.info(
                    category="agent",
                    message="Agent connected",
                    details={"serial": agent_serial, "connection_type": "websocket"},
                    device_id=device.id,
                )

            else:
                # New device - validate enrollment key
                result = await db.execute(
                    select(EnrollmentKey).where(EnrollmentKey.key == enrollment_key)
                )
                key = result.scalar_one_or_none()

                if not key:
                    await websocket.close(code=4006, reason="Invalid enrollment key")
                    return

                # Check expiry
                if key.expires_at and key.expires_at < datetime.now(timezone.utc):
                    await websocket.close(code=4007, reason="Enrollment key expired")
                    return

                # Check max uses
                if key.max_uses and key.uses >= key.max_uses:
                    await websocket.close(code=4008, reason="Enrollment key usage limit reached")
                    return

                # Check if device with this serial is already adopted
                result = await db.execute(
                    select(Device).where(
                        and_(
                            Device.serial == agent_serial,
                            Device.connection_mode == ConnectionMode.AGENT.value
                        )
                    )
                )
                existing_device = result.scalar_one_or_none()

                if existing_device:
                    # Device already adopted - reconnect it instead of creating pending
                    logger.info(f"Reconnecting existing device {agent_serial} (id={existing_device.id})")

                    # Generate new token if needed
                    if not existing_device.device_token:
                        existing_device.device_token = secrets.token_hex(32)

                    existing_device.last_seen = datetime.now(timezone.utc)
                    existing_device.status = "online"
                    existing_device.agent_metrics = {
                        "connection_type": "websocket",
                        "agent_version": payload.get("agent_version"),
                        "reconnected_at": datetime.now(timezone.utc).isoformat(),
                    }
                    await db.commit()

                    # Register with agent manager as adopted
                    registration_info = {k: v for k, v in payload.items()
                                        if k not in ('enrollment_key', 'device_token', 'serial')}
                    agent = await agent_manager.register_agent(
                        websocket=websocket,
                        serial=agent_serial,
                        device_token=existing_device.device_token,
                        **registration_info
                    )
                    agent.device_id = existing_device.id
                    agent.adopted = True

                    # Send adoption message so agent saves the token
                    await agent_manager.send_to_agent(agent_serial, {
                        "type": "adopted",
                        "payload": {
                            "device_id": existing_device.id,
                            "device_token": existing_device.device_token,
                        }
                    })

                    logger.info(f"Existing device reconnected: {agent_serial} (device_id={existing_device.id})")
                    await system_logger.info(
                        category="agent",
                        message="Existing agent reconnected",
                        details={"serial": agent_serial, "connection_type": "websocket"},
                        device_id=existing_device.id,
                    )

                else:
                    # Truly new device - create pending device
                    result = await db.execute(
                        select(PendingDevice).where(PendingDevice.serial == agent_serial)
                    )
                    pending = result.scalar_one_or_none()

                    # Add connection type to payload for WebSocket agents
                    payload["connection_type"] = "websocket"

                    if pending:
                        # Update existing pending device
                        pending.last_seen = datetime.now(timezone.utc)
                        pending.board = payload.get("board")
                        pending.version = payload.get("version")
                        pending.identity = payload.get("identity")
                        pending.architecture = payload.get("architecture")
                        pending.payload = payload
                    else:
                        # Create new pending device
                        key.uses += 1  # Increment usage
                        pending = PendingDevice(
                            serial=agent_serial,
                            enrollment_key=enrollment_key,
                            org_id=key.org_id,
                            board=payload.get("board"),
                            version=payload.get("version"),
                            identity=payload.get("identity"),
                            architecture=payload.get("architecture"),
                            payload=payload,
                        )
                        db.add(pending)

                    await db.commit()

                    # Register with agent manager (not adopted)
                    registration_info = {k: v for k, v in payload.items()
                                        if k not in ('enrollment_key', 'device_token', 'serial')}
                    agent = await agent_manager.register_agent(
                        websocket=websocket,
                        serial=agent_serial,
                        enrollment_key=enrollment_key,
                        **registration_info
                    )

                    logger.info(f"Pending agent connected: {agent_serial}")
                    await system_logger.info(
                        category="agent",
                        message="New pending agent registered",
                        details={
                            "serial": agent_serial,
                            "board": payload.get("board"),
                            "version": payload.get("version"),
                            "connection_type": "websocket",
                        },
                    )

        # Main message loop — reuse a single DB session for the connection lifetime
        async with async_session_maker() as db:
            while True:
                try:
                    data = await receive_json_safe(websocket)
                    if data is None:
                        logger.warning(f"Invalid/oversized message from agent {agent_serial}")
                        continue

                    msg_type = data.get("type")
                    payload = data.get("payload", {})
                    msg_id = data.get("id")

                    if msg_type == "heartbeat":
                        await handle_agent_heartbeat(db, agent_serial, payload)

                    elif msg_type == "response":
                        # Handle command/fetch response
                        response_id = payload.get("id") or msg_id
                        if response_id:
                            await agent_manager.handle_response(agent_serial, response_id, payload)

                    elif msg_type == "terminal_output":
                        # Terminal output - forward to frontend
                        session_id = payload.get("session_id")
                        data = payload.get("data")
                        if session_id and data:
                            await agent_manager.handle_terminal_output(agent_serial, session_id, data)

                    elif msg_type == "terminal_status":
                        # Terminal status - forward to frontend
                        session_id = payload.get("session_id")
                        connected = payload.get("connected", False)
                        error = payload.get("error")
                        if session_id:
                            await agent_manager.handle_terminal_status(agent_serial, session_id, connected, error)

                    else:
                        logger.warning(f"Unknown message type from {agent_serial}: {msg_type}")

                except json.JSONDecodeError:
                    logger.warning(f"Invalid JSON from agent {agent_serial}")

    except WebSocketDisconnect:
        logger.info(f"Agent disconnected: {agent_serial}")
        if agent_serial:
            await system_logger.info(
                category="agent",
                message="Agent disconnected",
                details={"serial": agent_serial, "reason": "websocket_disconnect"},
            )
    except Exception as e:
        logger.error(f"Agent WebSocket error: {e}")
        if agent_serial:
            await system_logger.error(
                category="agent",
                message=f"Agent WebSocket error: {type(e).__name__}",
                details={"serial": agent_serial, "error": str(e)},
                exc_info=True,
            )
    finally:
        # Cleanup. Pass this handler's own connection: if the agent already reconnected, the
        # registry holds the new socket and must not be touched — and the device stays online.
        if agent_serial:
            removed = await agent_manager.unregister_agent(agent_serial, agent)

            if removed:
                # Update device status to offline
                async with async_session_maker() as db:
                    result = await db.execute(
                        select(Device).where(
                            and_(
                                Device.serial == agent_serial,
                                Device.connection_mode == ConnectionMode.AGENT.value
                            )
                        )
                    )
                    device = result.scalars().first()
                    if device:
                        device.status = "offline"
                        device.last_seen = datetime.now(timezone.utc)
                        await db.commit()

        # Notify rate limiter that connection is closed
        await ws_rate_limiter.connection_closed(websocket)


async def handle_agent_heartbeat(db: AsyncSession, serial: str, payload: dict):
    """Process heartbeat from agent and update database.

    Accepts an existing DB session to avoid creating a new one per heartbeat.
    """
    await agent_manager.update_heartbeat(serial, payload)

    result = await db.execute(
        select(Device).where(
            and_(
                Device.serial == serial,
                Device.connection_mode == ConnectionMode.AGENT.value
            )
        )
    )
    device = result.scalars().first()

    if device:
        device.last_seen = datetime.now(timezone.utc)
        device.status = "online"

        # Extract system info
        system_info = payload.get("system", {})

        # Update agent metrics
        device.agent_metrics = {
            "connection_type": "websocket",
            "uptime": system_info.get("uptime"),
            "cpu_load": system_info.get("cpu_load"),
            "memory_free": system_info.get("memory_free"),
            "memory_total": system_info.get("memory_total"),
            "memory_percent": system_info.get("memory_percent"),
            "disk_free": system_info.get("disk_free"),
            "disk_total": system_info.get("disk_total"),
            "interfaces": payload.get("interfaces"),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

        await db.commit()


# ============== Helper Endpoints ==============

@router.get("/ws/status")
async def get_agent_ws_status(current_user: CurrentAdmin):
    """Get status of WebSocket agent connections. Requires admin."""
    return {
        "connected_count": agent_manager.get_connection_count(),
        "connected_serials": agent_manager.get_connected_serials(),
    }


@router.post("/ws/send/{serial}")
async def send_to_agent(
    serial: str,
    command_type: str = Query(default="fetch", description="Command type: fetch or exec"),
    command: str = Query(..., description="Command or resource to fetch"),
    *,
    current_user: CurrentAdmin,
):
    """Send a command to a connected WebSocket agent. Requires admin; every call is logged."""
    if command_type not in RELAY_COMMAND_TYPES:
        raise HTTPException(status_code=400, detail=f"command_type must be one of: {', '.join(RELAY_COMMAND_TYPES)}")
    if not agent_manager.is_connected(serial):
        raise HTTPException(status_code=404, detail="Agent not connected")

    logger.info(
        f"Agent relay by {current_user.username if current_user else 'anonymous'}: "
        f"{command_type} {command!r} -> {serial}"
    )

    command_id = secrets.token_hex(8)
    result = await agent_manager.send_command(
        serial=serial,
        command_id=command_id,
        command_type=command_type,
        command=command,
        timeout=30
    )

    if result is None:
        raise HTTPException(status_code=500, detail="Failed to send command")

    return result


# ============== Agent Terminal WebSocket ==============

@router.websocket("/terminal/{device_id}")
async def agent_terminal_websocket(
    websocket: WebSocket,
    device_id: int,
    token: str = Query(default="", description="JWT token for authentication (deprecated - use subprotocol)"),
):
    """
    WebSocket endpoint for terminal access via container agent.

    Authentication (in order of preference):
    1. Sec-WebSocket-Protocol header with format "access_token, <jwt>" (recommended)
    2. Query parameter ?token=<jwt> (deprecated - token appears in server logs)

    Messages from client (same as direct terminal):
    - {"type": "input", "data": "<base64>"}  - Send input to terminal
    - {"type": "resize", "cols": 120, "rows": 40}  - Resize terminal
    - {"type": "ping"}  - Keepalive

    Messages from server:
    - {"type": "output", "data": "<base64>"}  - Terminal output
    - {"type": "status", "connected": true/false}  - Connection status
    - {"type": "error", "message": "..."}  - Error message
    """
    # Check rate limit before accepting connection
    allowed, reason = await ws_rate_limiter.check_rate_limit(websocket)
    if not allowed:
        await websocket.close(code=4029, reason=f"Rate limit exceeded: {reason}")
        return

    from app.core.security import decode_access_token
    from app.models import User, UserRole
    from app.config import get_settings

    settings = get_settings()

    # Extract token from subprotocol header (preferred) or query param (deprecated)
    auth_token = token
    subprotocol = None

    # Check for token in Sec-WebSocket-Protocol header
    # Client sends: Sec-WebSocket-Protocol: access_token, <jwt_token>
    protocols = websocket.headers.get("sec-websocket-protocol", "").split(", ")
    if len(protocols) >= 2 and protocols[0] == "access_token":
        auth_token = protocols[1]
        subprotocol = "access_token"  # Echo back to confirm protocol

    # Verify token and check permissions (skip if auth is disabled)
    if not settings.auth_disabled:
        payload = decode_access_token(auth_token)
        if payload is None:
            await websocket.close(code=4001, reason="Invalid or expired token")
            return

        user_id = payload.get("sub")
        if user_id is None:
            await websocket.close(code=4001, reason="Invalid token")
            return

        async with async_session_maker() as db:
            result = await db.execute(select(User).where(User.id == int(user_id)))
            user = result.scalar_one_or_none()

            if not user or not user.is_active:
                await websocket.close(code=4002, reason="User not found or inactive")
                return

            if user.role == UserRole.VIEWER.value:
                await websocket.close(code=4003, reason="Terminal access denied for viewer role")
                return

    # Get device and verify it's an agent device
    async with async_session_maker() as db:
        result = await db.execute(
            select(Device).where(Device.id == device_id)
        )
        device = result.scalar_one_or_none()

        if not device:
            await websocket.close(code=4004, reason="Device not found")
            return

        if device.connection_mode != ConnectionMode.AGENT.value:
            await websocket.close(code=4005, reason="Device is not using agent connection mode")
            return

        serial = device.serial

    # Check if agent is connected
    if not agent_manager.is_connected(serial):
        await websocket.close(code=4006, reason="Agent is not connected")
        return

    await websocket.accept(subprotocol=subprotocol)
    logger.info(f"Agent terminal WebSocket accepted for device {device_id} (serial={serial})")

    # Generate session ID
    session_id = secrets.token_hex(16)

    try:
        # Start terminal session on agent
        success = await agent_manager.start_terminal_session(
            serial=serial,
            session_id=session_id,
            frontend_ws=websocket,
            cols=120,
            rows=40,
        )

        if not success:
            await websocket.send_json({
                "type": "error",
                "message": "Failed to start terminal session on agent",
            })
            await websocket.close(code=4007, reason="Failed to start terminal")
            return

        # Handle incoming messages from frontend
        while True:
            try:
                data = await receive_json_safe(websocket)
                if data is None:
                    await websocket.send_json({
                        "type": "error",
                        "message": "Invalid or oversized message"
                    })
                    continue

                msg_type = data.get("type")

                if msg_type == "input":
                    # Forward input to agent
                    input_data = data.get("data", "")
                    await agent_manager.send_terminal_input(serial, session_id, input_data)

                elif msg_type == "resize":
                    # Forward resize to agent
                    cols = data.get("cols", 120)
                    rows = data.get("rows", 40)
                    await agent_manager.resize_terminal(serial, session_id, cols, rows)

                elif msg_type == "ping":
                    await websocket.send_json({"type": "pong"})

            except json.JSONDecodeError:
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid JSON message",
                })

    except WebSocketDisconnect:
        logger.info(f"Agent terminal disconnected: session={session_id}")
    except Exception as e:
        logger.error(f"Agent terminal error: {e}")
        try:
            await websocket.send_json({
                "type": "error",
                "message": f"Terminal error: {str(e)}",
            })
        except Exception:
            pass
    finally:
        # Clean up terminal session
        await agent_manager.close_terminal_session(serial, session_id)
        # Notify rate limiter that connection is closed
        await ws_rate_limiter.connection_closed(websocket)
