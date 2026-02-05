import json
import logging
import asyncio
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, status, Query
from sqlalchemy import select

from app.database import async_session_maker
from app.core.security import decrypt_credential, decode_access_token
from app.core.ssh_manager import ssh_manager
from app.core.system_logger import system_logger
from app.core.rate_limiter import ws_rate_limiter
from app.models import Device, User, UserRole
from app.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter()

# Maximum WebSocket message size (64KB) - prevents memory exhaustion attacks
MAX_WS_MESSAGE_SIZE = 64 * 1024  # 64KB


async def get_user_from_token(token: str) -> User | None:
    """Get user from JWT token for WebSocket authentication."""
    payload = decode_access_token(token)
    if payload is None:
        return None

    user_id = payload.get("sub")
    if user_id is None:
        return None

    async with async_session_maker() as db:
        result = await db.execute(select(User).where(User.id == int(user_id)))
        return result.scalar_one_or_none()


async def get_device_for_terminal(device_id: int) -> Device:
    """Get device from database for terminal connection."""
    async with async_session_maker() as db:
        result = await db.execute(select(Device).where(Device.id == device_id))
        device = result.scalar_one_or_none()
        if device is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Device not found",
            )
        return device


@router.websocket("/devices/{device_id}/terminal")
async def terminal_websocket(
    websocket: WebSocket,
    device_id: int,
    token: str = Query(default="", description="JWT token for authentication (deprecated - use subprotocol)"),
):
    """
    WebSocket endpoint for SSH terminal proxy.

    Authentication (in order of preference):
    1. Sec-WebSocket-Protocol header with format "access_token, <jwt>" (recommended)
    2. Query parameter ?token=<jwt> (deprecated - token appears in server logs)

    Messages from client:
    - {"type": "input", "data": "<base64>"}  - Send input to terminal
    - {"type": "resize", "cols": 120, "rows": 40}  - Resize terminal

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
        user = await get_user_from_token(auth_token)
        if user is None:
            await websocket.close(code=4001, reason="Invalid or expired token")
            return

        # Check if user has terminal access using permission system
        # Superuser bypasses, admin/viewer check permission set or role defaults
        if not user.can_write("terminal"):
            await websocket.close(code=4003, reason="Terminal access denied")
            return

        if not user.is_active:
            await websocket.close(code=4002, reason="User account is inactive")
            return

    # Accept the WebSocket connection (with subprotocol if used)
    await websocket.accept(subprotocol=subprotocol)
    logger.info(f"WebSocket accepted for device {device_id}")

    session_id = None

    try:
        # Get device from database
        device = await get_device_for_terminal(device_id)
        logger.info(f"Found device: {device.host}, ssh_port: {device.ssh_port}")

        # Decrypt credentials - fall back to API credentials if SSH not set
        ssh_password = device.ssh_password or device.api_password
        logger.info(f"SSH password set: {bool(device.ssh_password)}, API password set: {bool(device.api_password)}")
        password = decrypt_credential(ssh_password) if ssh_password else None

        # Use SSH user if set, otherwise use API user
        username = device.ssh_user or device.api_user
        logger.info(f"Using username: {username}")

        if not password:
            logger.error("No credentials configured for this device")
            await system_logger.error(
                category="connection",
                message="SSH connection failed: No credentials configured",
                details={"host": device.host, "port": device.ssh_port},
                device_id=device.id,
            )
            await websocket.send_json({
                "type": "error",
                "message": "No credentials configured for this device",
            })
            await websocket.close(code=4002, reason="No credentials")
            return

        # Create SSH session
        try:
            logger.info(f"Creating SSH session to {device.host}:{device.ssh_port}")
            session_id = await ssh_manager.create_session(
                device_id=device.id,
                host=device.host,
                port=device.ssh_port,
                username=username,
                password=password,
                websocket=websocket,
            )
            logger.info(f"SSH session created: {session_id}")

            # Notify client that connection is established
            await websocket.send_json({
                "type": "status",
                "connected": True,
            })

        except ConnectionError as e:
            logger.error(f"SSH connection failed: {e}")
            await system_logger.error(
                category="connection",
                message=f"SSH connection failed: {e}",
                details={"host": device.host, "port": device.ssh_port, "username": username},
                device_id=device.id,
            )
            await websocket.send_json({
                "type": "error",
                "message": str(e),
            })
            await websocket.close(code=4003, reason="SSH connection failed")
            return

        # Handle incoming messages from client
        while True:
            try:
                data = await websocket.receive_text()

                # Check message size to prevent memory exhaustion
                if len(data) > MAX_WS_MESSAGE_SIZE:
                    logger.warning(f"WebSocket message too large: {len(data)} bytes")
                    await websocket.send_json({
                        "type": "error",
                        "message": "Message too large"
                    })
                    continue

                message = json.loads(data)

                msg_type = message.get("type")

                if msg_type == "input":
                    # Send input to SSH
                    input_data = message.get("data", "")
                    await ssh_manager.send_input(session_id, input_data)

                elif msg_type == "resize":
                    # Resize terminal
                    cols = message.get("cols", 120)
                    rows = message.get("rows", 40)
                    await ssh_manager.resize_terminal(session_id, cols, rows)

                elif msg_type == "ping":
                    # Respond to ping
                    await websocket.send_json({"type": "pong"})

            except json.JSONDecodeError:
                await websocket.send_json({
                    "type": "error",
                    "message": "Invalid JSON message",
                })

    except WebSocketDisconnect:
        logger.debug(f"WebSocket disconnected for device {device_id}")
    except asyncio.CancelledError:
        logger.debug(f"WebSocket cancelled for device {device_id}")
    except ConnectionError as e:
        logger.debug(f"Connection error for device {device_id}: {type(e).__name__}: {e}")
        try:
            await websocket.send_json({
                "type": "error",
                "message": "Connection lost",
            })
        except Exception:
            pass
    except Exception as e:
        logger.warning(f"Unexpected WebSocket error for device {device_id}: {type(e).__name__}: {e}")
        try:
            await websocket.send_json({
                "type": "error",
                "message": f"Unexpected error: {type(e).__name__}",
            })
        except Exception:
            pass
    finally:
        # Clean up SSH session
        if session_id:
            await ssh_manager.close_session(session_id)
        # Notify rate limiter that connection is closed
        await ws_rate_limiter.connection_closed(websocket)
