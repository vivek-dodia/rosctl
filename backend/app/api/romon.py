import asyncio
import base64
import json
import re
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect, status, Query
from sqlalchemy import select, delete
import asyncssh

import logging

MAC_RE = re.compile(r"^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$")
USERNAME_RE = re.compile(r"^[A-Za-z0-9._@-]+$")

from app.api.deps import DB, CurrentUser
from app.api.devices import (
    execute_agent_fetch,
    sanitize_error_message,
)
from app.database import async_session_maker
from app.core.security import decrypt_credential, decode_access_token
from app.core.rate_limiter import ws_rate_limiter
from app.core.system_logger import system_logger
from app.config import get_settings
from app.models import Device, User
from app.models.credential import CredentialSet
from app.models.romon_peer import RomonPeer
from app.schemas.romon import RomonPeerResponse, RomonPeerListResponse

logger = logging.getLogger(__name__)

router = APIRouter()


ANSI_ESCAPE_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]|\x1b\].*?\x07|\x1b[()][AB012]")


def _strip_ansi(text: str) -> str:
    """Remove ANSI escape sequences from terminal output."""
    return ANSI_ESCAPE_RE.sub("", text)


def _parse_discover_output(raw_output: str) -> list[dict]:
    """
    Parse tabular output from ``/tool/romon/discover`` CLI into a list of dicts.

    The interactive discover output contains multiple page refreshes and
    repeated entries. This parser handles all of that and deduplicates by
    MAC address (later entries win, as they may have updated active status).
    """
    text = _strip_ansi(raw_output)
    lines = text.splitlines()

    # Collect all header occurrences — each page refresh starts with a new header.
    # We'll parse from each header forward, skipping separator lines.
    col_positions: list[tuple[str, int]] = []
    peers_by_mac: dict[str, dict] = {}  # dedup by address
    current_peer: dict | None = None

    parsing = False  # True when we're inside a data section after a header

    def _extract_cols(ln: str, cols: list[tuple[str, int]]) -> dict[str, str]:
        row: dict[str, str] = {}
        for j, (cn, start) in enumerate(cols):
            end = cols[j + 1][1] if j + 1 < len(cols) else len(ln)
            val = ln[start:end].strip() if start < len(ln) else ""
            if val.endswith(">"):
                val = val[:-1].strip()
            row[cn] = val
        return row

    for line in lines:
        stripped = line.strip()

        # Detect header row to (re)calibrate column positions
        if re.search(r"ADDRESS\s+COS|ADDRESS\s+COST", line):
            # Save any in-progress peer
            if current_peer and current_peer.get("address"):
                peers_by_mac[current_peer["address"]] = current_peer
                current_peer = None

            col_positions = []
            for m in re.finditer(r"[A-Z][A-Z0-9_/-]+", line):
                col_name = m.group(0).lower().replace("-", "_")
                # Normalize truncated column names (e.g. COS -> cost, H -> hops)
                if col_name == "cos":
                    col_name = "cost"
                elif col_name == "h":
                    col_name = "hops"
                elif col_name in ("l2mt", "l2mtu"):
                    col_name = "l2mtu"
                elif col_name in ("vers", "version"):
                    col_name = "version"
                col_positions.append((col_name, m.start()))
            parsing = True
            continue

        # Skip non-data lines
        if not parsing or not col_positions:
            continue
        if not stripped:
            continue
        # Skip separator / status lines but DON'T stop — more pages may follow
        if stripped.startswith("-- [") or stripped.startswith("Flags:") or stripped.startswith("Columns:"):
            continue
        # Skip RouterOS prompt lines
        if stripped.startswith("[") and "@" in stripped:
            continue
        # Skip lines that are just ">" (truncation indicator)
        if stripped == ">":
            continue

        # Check for ADDRESS column start position
        addr_start = col_positions[0][1]
        prefix = line[:addr_start] if addr_start < len(line) else ""

        row = _extract_cols(line, col_positions)
        addr = row.get("address", "")

        if addr and re.match(r"[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}", addr):
            # Save previous peer
            if current_peer and current_peer.get("address"):
                peers_by_mac[current_peer["address"]] = current_peer
            current_peer = row
            current_peer["is_active"] = "A" in prefix
        elif current_peer is not None:
            # Continuation line — append to PATH
            path_val = row.get("path", "").strip()
            if path_val:
                current_peer["path"] = (
                    current_peer.get("path", "") + "," + path_val
                )

    # Save last peer
    if current_peer and current_peer.get("address"):
        peers_by_mac[current_peer["address"]] = current_peer

    return list(peers_by_mac.values())


async def _ssh_read_until(process, patterns: list[str], timeout: float = 10):
    """
    Read SSH output until one of the patterns is found (after stripping ANSI)
    or timeout. Returns (buffer_bytes, matched_pattern_or_None).
    """
    buffer = b""
    deadline = asyncio.get_running_loop().time() + timeout
    while True:
        remaining = deadline - asyncio.get_running_loop().time()
        if remaining <= 0:
            return buffer, None
        try:
            chunk = await asyncio.wait_for(
                process.stdout.read(4096), timeout=remaining
            )
            if not chunk:
                return buffer, None
            buffer += chunk
            clean = _strip_ansi(buffer.decode("utf-8", errors="replace"))
            for pattern in patterns:
                if pattern in clean:
                    return buffer, pattern
        except asyncio.TimeoutError:
            return buffer, None


async def _discover_via_ssh(device) -> list[dict]:
    """
    Run RoMON discovery via SSH since the RouterOS API does not support
    the interactive ``/tool/romon/discover`` command.

    Opens an SSH session, starts discovery, waits for results, then quits.
    """
    ssh_password = device.ssh_password or device.api_password
    password = decrypt_credential(ssh_password) if ssh_password else None
    username = device.ssh_user or device.api_user

    if not password:
        raise ValueError("No credentials configured for device")

    conn = await asyncssh.connect(
        host=device.host,
        port=device.ssh_port,
        username=username,
        password=password,
        known_hosts=None,
    )
    try:
        process = await conn.create_process(
            term_type="dumb",  # avoid ANSI control sequences
            term_size=(250, 500),  # wide + tall to avoid pagination
            encoding=None,
        )

        # Wait for initial RouterOS prompt
        buf, match = await _ssh_read_until(process, ["> ", "] "], timeout=15)
        if match is None:
            logger.error(
                f"SSH prompt timeout. Buffer: {_strip_ansi(buf.decode('utf-8', errors='replace'))[-300:]}"
            )
            raise TimeoutError("Timed out waiting for RouterOS prompt")

        # Start interactive discovery (streams results until quit)
        process.stdin.write(b"/tool/romon/discover\n")

        # Wait for discovery to accumulate peers
        await asyncio.sleep(8)

        # Scroll through all pages by sending space repeatedly.
        # Each page shows ~8 peers; send enough to cover large networks.
        all_output = b""
        for _ in range(25):  # up to ~200 peers
            # Drain whatever is currently in the buffer
            page_buf = b""
            try:
                while True:
                    chunk = await asyncio.wait_for(
                        process.stdout.read(8192), timeout=0.3
                    )
                    if chunk:
                        page_buf += chunk
                    else:
                        break
            except asyncio.TimeoutError:
                pass

            all_output += page_buf
            clean_page = _strip_ansi(page_buf.decode("utf-8", errors="replace"))

            # If no "down" in the status bar, we've reached the last page
            if page_buf and "down" not in clean_page:
                break

            # Send space to scroll to next page
            process.stdin.write(b" ")
            await asyncio.sleep(0.3)

        # Quit the interactive discovery session
        process.stdin.write(b"q")

        # Wait for prompt to return
        buf2, _ = await _ssh_read_until(process, ["> ", "] "], timeout=10)

        output = (all_output + buf2).decode("utf-8", errors="replace")
        clean = _strip_ansi(output)
        logger.debug(f"RoMON discover output ({len(clean)} chars)")

        process.stdin.write(b"/quit\n")
        return _parse_discover_output(output)
    finally:
        conn.close()


def _parse_romon_peers(raw_data: list[dict], device_id: int) -> list[dict]:
    """
    Parse raw RoMON discover output into normalized peer dicts.

    RouterOS API returns kebab-case keys; we normalize to snake_case.
    The active flag may appear in a `.flags` field (e.g., 'X' for inactive)
    or as a separate key.
    """
    def safe_int(val):
        if val is None:
            return None
        try:
            return int(val)
        except (ValueError, TypeError):
            return None

    peers = []
    for item in raw_data:
        # Normalize keys: kebab-case -> snake_case
        norm = {k.replace("-", "_"): v for k, v in item.items()}

        # Determine active status
        if "is_active" in norm:
            # SSH parser provides a boolean directly
            is_active = bool(norm["is_active"])
        elif "active" in norm:
            is_active = str(norm["active"]).lower() in ("true", "yes", "1")
        else:
            # RouterOS API flags: empty or no 'X' means active
            flags = norm.get(".flags", norm.get("flags", ""))
            is_active = "X" not in str(flags) if flags else True

        peer = {
            "device_id": device_id,
            "address": norm.get("address", ""),
            "cost": safe_int(norm.get("cost")),
            "hops": safe_int(norm.get("hops")),
            "path": norm.get("path"),
            "l2mtu": safe_int(norm.get("l2mtu") or norm.get("l2_mtu")),
            "identity": norm.get("identity"),
            "version": norm.get("version"),
            "board": norm.get("board"),
            "uptime": norm.get("uptime"),
            "is_active": is_active,
        }
        peers.append(peer)

    return peers


async def _upsert_romon_peers(
    db, device_id: int, parsed_peers: list[dict]
) -> list[RomonPeer]:
    """
    Delete existing RomonPeer rows for this device and insert new ones.
    Also performs soft-linking: if a peer's identity matches another device
    in the DB, set linked_device_id (excluding the gateway device itself).
    """
    # Delete existing peers for this device
    await db.execute(
        delete(RomonPeer).where(RomonPeer.device_id == device_id)
    )

    if not parsed_peers:
        await db.commit()
        return []

    # Collect identities for soft-linking
    identities = [p["identity"] for p in parsed_peers if p.get("identity")]

    # Find matching devices by identity (exclude the gateway device itself)
    linked_map: dict[str, int] = {}
    if identities:
        result = await db.execute(
            select(Device.id, Device.identity).where(
                Device.identity.in_(identities),
                Device.id != device_id,
            )
        )
        for dev_id, dev_identity in result.all():
            if dev_identity:
                linked_map[dev_identity] = dev_id

    now = datetime.now(timezone.utc)
    db_peers = []
    for peer_data in parsed_peers:
        peer = RomonPeer(
            device_id=peer_data["device_id"],
            address=peer_data["address"],
            cost=peer_data["cost"],
            hops=peer_data["hops"],
            path=peer_data["path"],
            l2mtu=peer_data["l2mtu"],
            identity=peer_data["identity"],
            version=peer_data["version"],
            board=peer_data["board"],
            uptime=peer_data["uptime"],
            is_active=peer_data["is_active"],
            linked_device_id=linked_map.get(peer_data.get("identity")),
            discovered_at=now,
        )
        db.add(peer)
        db_peers.append(peer)

    await db.commit()

    # Refresh all to get generated IDs
    for peer in db_peers:
        await db.refresh(peer)

    return db_peers


def _build_peer_response(
    peer: RomonPeer, linked_names: dict[int, str]
) -> RomonPeerResponse:
    """Build a RomonPeerResponse from a RomonPeer model instance."""
    return RomonPeerResponse(
        id=peer.id,
        device_id=peer.device_id,
        address=peer.address,
        cost=peer.cost,
        hops=peer.hops,
        path=peer.path,
        l2mtu=peer.l2mtu,
        identity=peer.identity,
        version=peer.version,
        board=peer.board,
        uptime=peer.uptime,
        is_active=peer.is_active,
        linked_device_id=peer.linked_device_id,
        linked_device_name=linked_names.get(peer.linked_device_id) if peer.linked_device_id else None,
        discovered_at=peer.discovered_at,
    )


@router.get("/devices/{device_id}/romon/peers", response_model=RomonPeerListResponse)
async def get_romon_peers(
    device_id: int,
    db: DB,
    current_user: CurrentUser,
):
    """Return cached RoMON peers from the database for instant page load."""
    # Verify device exists
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Fetch cached peers
    result = await db.execute(
        select(RomonPeer).where(RomonPeer.device_id == device_id)
    )
    peers = list(result.scalars().all())

    # Build linked device name map
    linked_ids = [p.linked_device_id for p in peers if p.linked_device_id]
    linked_names: dict[int, str] = {}
    if linked_ids:
        result = await db.execute(
            select(Device.id, Device.identity, Device.name).where(
                Device.id.in_(linked_ids)
            )
        )
        for dev_id, dev_identity, dev_name in result.all():
            linked_names[dev_id] = dev_identity or dev_name or f"Device {dev_id}"

    # Determine most recent discovered_at
    discovered_at = None
    if peers:
        discovered_at = max(p.discovered_at for p in peers)

    peer_responses = [_build_peer_response(p, linked_names) for p in peers]

    return RomonPeerListResponse(
        peers=peer_responses,
        total=len(peer_responses),
        discovered_at=discovered_at,
    )


@router.post("/devices/{device_id}/romon/discover", response_model=RomonPeerListResponse)
async def discover_romon_peers(
    device_id: int,
    db: DB,
    current_user: CurrentUser,
):
    """
    Run /tool/romon/discover on the device, parse results,
    upsert into DB, and return discovered peers.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    raw_data: list[dict] = []

    # ---- Agent mode ----
    if device.connection_mode == "agent":
        agent_result = await execute_agent_fetch(device, "/tool/romon/discover", db)

        if not agent_result.success:
            error_msg = agent_result.error or "RoMON discovery failed"
            # Check if RoMON might not be enabled
            if "no such command" in error_msg.lower():
                error_msg = (
                    "RoMON is not enabled or not available on this device. "
                    "Enable it under /tool/romon in RouterOS."
                )
            await system_logger.error(
                category="romon",
                message="RoMON discovery failed (agent mode)",
                details={"error": error_msg},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=sanitize_error_message(error_msg),
            )

        raw_data = agent_result.data or []

    # ---- Direct mode (SSH-based, since RouterOS API doesn't support /tool/romon/discover) ----
    else:
        try:
            raw_data = await _discover_via_ssh(device)

            # Update device status on successful connection
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            await db.commit()

        except asyncssh.Error as e:
            error_msg = sanitize_error_message(str(e))
            await system_logger.error(
                category="romon",
                message="RoMON discovery failed - SSH connection error",
                details={"error": error_msg},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"SSH connection error: {error_msg}",
            )
        except (ConnectionError, TimeoutError, OSError, ValueError) as e:
            error_msg = sanitize_error_message(str(e))
            logger.debug(f"Device {device_id} RoMON discover failed: {type(e).__name__}: {e}")
            await system_logger.error(
                category="romon",
                message=f"RoMON discovery failed: {type(e).__name__}",
                details={"error": error_msg},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=error_msg,
            )
        except Exception as e:
            logger.warning(f"Unexpected error during RoMON discover on device {device_id}: {type(e).__name__}: {e}")
            await system_logger.error(
                category="romon",
                message=f"RoMON discovery failed - unexpected error: {type(e).__name__}",
                details={"error": str(e)},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Error: {sanitize_error_message(str(e))}",
            )

    # Parse and upsert peers
    parsed_peers = _parse_romon_peers(raw_data, device_id)
    db_peers = await _upsert_romon_peers(db, device_id, parsed_peers)

    # Build linked device name map
    linked_ids = [p.linked_device_id for p in db_peers if p.linked_device_id]
    linked_names: dict[int, str] = {}
    if linked_ids:
        result = await db.execute(
            select(Device.id, Device.identity, Device.name).where(
                Device.id.in_(linked_ids)
            )
        )
        for dev_id, dev_identity, dev_name in result.all():
            linked_names[dev_id] = dev_identity or dev_name or f"Device {dev_id}"

    now = datetime.now(timezone.utc)
    peer_responses = [_build_peer_response(p, linked_names) for p in db_peers]

    await system_logger.info(
        category="romon",
        message=f"RoMON discovery completed: {len(db_peers)} peers found",
        details={"peer_count": len(db_peers)},
        device_id=device.id,
        user_id=current_user.id if current_user else None,
    )

    return RomonPeerListResponse(
        peers=peer_responses,
        total=len(peer_responses),
        discovered_at=now,
    )


# ---------------------------------------------------------------------------
# RoMON Terminal WebSocket
# ---------------------------------------------------------------------------

# Maximum WebSocket message size (64KB) - prevents memory exhaustion attacks
MAX_WS_MESSAGE_SIZE = 64 * 1024  # 64KB


async def _get_user_from_token(token: str) -> User | None:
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


async def _get_device(device_id: int) -> Device | None:
    """Get device from database."""
    async with async_session_maker() as db:
        result = await db.execute(select(Device).where(Device.id == device_id))
        return result.scalar_one_or_none()


@router.websocket("/devices/{device_id}/romon/terminal/{mac}")
async def romon_terminal_websocket(
    websocket: WebSocket,
    device_id: int,
    mac: str,
    token: str = Query(
        default="",
        description="JWT token for authentication (deprecated - use subprotocol)",
    ),
):
    """
    WebSocket endpoint for RoMON terminal proxy.

    Chains an SSH session through the gateway device to a RoMON peer
    using ``/tool/romon/ssh``.

    Authentication (in order of preference):
    1. Sec-WebSocket-Protocol header with format "access_token, <jwt>"
    2. Query parameter ?token=<jwt> (deprecated)

    After WebSocket accept the client MUST send an initial message::

        {"type": "romon_auth", "user": "admin", "password": "..."}

    providing the credentials for the RoMON *peer*.

    Subsequent messages follow the same contract as the regular terminal:
    - {"type": "input", "data": "<base64>"}
    - {"type": "resize", "cols": 120, "rows": 40}
    - {"type": "ping"}
    """
    # -- Rate limit ----------------------------------------------------------
    allowed, reason = await ws_rate_limiter.check_rate_limit(websocket)
    if not allowed:
        await websocket.close(code=4029, reason=f"Rate limit exceeded: {reason}")
        return

    settings = get_settings()

    # -- Auth ----------------------------------------------------------------
    auth_token = token
    subprotocol = None

    protocols = websocket.headers.get("sec-websocket-protocol", "").split(", ")
    if len(protocols) >= 2 and protocols[0] == "access_token":
        auth_token = protocols[1]
        subprotocol = "access_token"

    if not settings.auth_disabled:
        user = await _get_user_from_token(auth_token)
        if user is None:
            await websocket.close(code=4001, reason="Invalid or expired token")
            return

        if not user.can_write("terminal"):
            await websocket.close(code=4003, reason="Terminal access denied")
            return

        if not user.is_active:
            await websocket.close(code=4002, reason="User account is inactive")
            return

    # -- Accept --------------------------------------------------------------
    await websocket.accept(subprotocol=subprotocol)
    logger.info(f"RoMON terminal WebSocket accepted for device {device_id}, peer {mac}")

    conn = None
    process = None
    read_task = None

    try:
        # -- Wait for romon_auth message from client -------------------------
        try:
            raw = await asyncio.wait_for(websocket.receive_text(), timeout=30)
            auth_msg = json.loads(raw)
        except asyncio.TimeoutError:
            await websocket.send_json(
                {"type": "error", "message": "Timeout waiting for RoMON auth message"}
            )
            await websocket.close(code=4008, reason="Auth timeout")
            return
        except json.JSONDecodeError:
            await websocket.send_json(
                {"type": "error", "message": "Invalid JSON in auth message"}
            )
            await websocket.close(code=4007, reason="Invalid auth message")
            return

        if auth_msg.get("type") != "romon_auth":
            await websocket.send_json(
                {"type": "error", "message": "Expected romon_auth message"}
            )
            await websocket.close(code=4007, reason="Expected romon_auth")
            return

        # -- Resolve credentials: saved credential_id or manual user/password --
        credential_id = auth_msg.get("credential_id")
        if credential_id is not None:
            try:
                credential_id = int(credential_id)
            except (ValueError, TypeError):
                await websocket.send_json(
                    {"type": "error", "message": "Invalid credential_id"}
                )
                await websocket.close(code=4007, reason="Invalid credential_id")
                return
            async with async_session_maker() as session:
                cred = await session.get(CredentialSet, credential_id)
            if cred is None:
                await websocket.send_json(
                    {"type": "error", "message": "Credential set not found"}
                )
                await websocket.close(code=4004, reason="Credential not found")
                return
            romon_user = cred.username
            romon_password = decrypt_credential(cred.encrypted_password)
        else:
            romon_user = auth_msg.get("user", "admin")
            romon_password = auth_msg.get("password", "")

        # -- Validate MAC and username to prevent command injection ----------
        if not MAC_RE.match(mac):
            await websocket.send_json(
                {"type": "error", "message": "Invalid MAC address format"}
            )
            await websocket.close(code=4007, reason="Invalid MAC")
            return

        if not USERNAME_RE.match(romon_user):
            await websocket.send_json(
                {"type": "error", "message": "Invalid username format"}
            )
            await websocket.close(code=4007, reason="Invalid username")
            return

        # -- Resolve gateway device ------------------------------------------
        device = await _get_device(device_id)
        if device is None:
            await websocket.send_json(
                {"type": "error", "message": "Device not found"}
            )
            await websocket.close(code=4004, reason="Device not found")
            return

        # Decrypt gateway credentials
        ssh_password = device.ssh_password or device.api_password
        gw_password = decrypt_credential(ssh_password) if ssh_password else None
        gw_username = device.ssh_user or device.api_user

        if not gw_password:
            logger.error(
                f"No credentials configured for gateway device {device_id}"
            )
            await system_logger.error(
                category="connection",
                message="RoMON SSH connection failed: No credentials configured on gateway",
                details={"host": device.host, "port": device.ssh_port},
                device_id=device.id,
            )
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "No credentials configured for the gateway device",
                }
            )
            await websocket.close(code=4002, reason="No credentials")
            return

        # -- SSH to gateway --------------------------------------------------
        try:
            logger.info(
                f"RoMON: connecting SSH to gateway {device.host}:{device.ssh_port}"
            )
            conn = await asyncssh.connect(
                host=device.host,
                port=device.ssh_port,
                username=gw_username,
                password=gw_password,
                known_hosts=None,
            )
            process = await conn.create_process(
                term_type="xterm-256color",
                term_size=(120, 40),
                encoding=None,  # binary mode
            )
            logger.info("RoMON: SSH connected to gateway, PTY created")
        except asyncssh.Error as e:
            logger.error(f"RoMON: SSH connection to gateway failed: {e}")
            await system_logger.error(
                category="connection",
                message=f"RoMON SSH connection to gateway failed: {e}",
                details={
                    "host": device.host,
                    "port": device.ssh_port,
                    "username": gw_username,
                },
                device_id=device.id,
            )
            await websocket.send_json(
                {"type": "error", "message": f"SSH connection to gateway failed: {e}"}
            )
            await websocket.close(code=4003, reason="SSH connection failed")
            return
        except Exception as e:
            logger.error(f"RoMON: gateway connection error: {e}")
            await websocket.send_json(
                {"type": "error", "message": f"Connection error: {e}"}
            )
            await websocket.close(code=4003, reason="Connection error")
            return

        # -- RoMON chaining sequence -----------------------------------------
        await websocket.send_json({"type": "progress", "step": "gateway_prompt", "message": "Connected to gateway, waiting for prompt..."})

        # 1. Wait for initial RouterOS prompt on the gateway
        output, match = await _ssh_read_until(process, ["> ", "] "], timeout=15)
        if match is None:
            logger.error("RoMON: timed out waiting for gateway prompt")
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Timed out waiting for gateway RouterOS prompt",
                }
            )
            await websocket.close(code=4008, reason="Gateway prompt timeout")
            return

        # 2. Send the romon ssh command
        await websocket.send_json({"type": "progress", "step": "romon_chain", "message": "Chaining to RoMON peer..."})
        cmd = f"/tool/romon/ssh address={mac} user={romon_user}\n"
        process.stdin.write(cmd.encode())
        logger.info(f"RoMON: sent chain command for peer {mac}")

        # 3. Wait for password prompt
        output, match = await _ssh_read_until(process, ["password:"], timeout=15)
        if match is None:
            logger.error(
                f"RoMON: timed out waiting for password prompt. "
                f"Buffer: {_strip_ansi(output.decode('utf-8', errors='replace'))[-500:]}"
            )
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Timed out waiting for RoMON peer password prompt",
                }
            )
            await websocket.close(code=4008, reason="Password prompt timeout")
            return

        logger.debug(
            f"RoMON: password prompt detected. Buffer tail: "
            f"{_strip_ansi(output.decode('utf-8', errors='replace'))[-200:]}"
        )

        # 4. Send peer password (small delay to let prompt settle)
        await websocket.send_json({"type": "progress", "step": "authenticating", "message": "Authenticating with peer..."})
        await asyncio.sleep(0.5)
        process.stdin.write(romon_password.encode() + b"\r")

        # 5. Wait for successful login (banner or new prompt)
        #    RoMON chaining over multiple hops can be slow — use generous timeout
        output, match = await _ssh_read_until(
            process,
            ["mikrotik routeros", "] >", "> ", "[@", "password:"],
            timeout=30,
        )
        output_text = output.decode("utf-8", errors="replace").lower()

        if match is None:
            logger.error(
                f"RoMON: timed out waiting for peer login confirmation. "
                f"Buffer ({len(output)} bytes): "
                f"{_strip_ansi(output.decode('utf-8', errors='replace'))[-500:]}"
            )
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "Timed out waiting for RoMON peer login",
                }
            )
            await websocket.close(code=4008, reason="Login timeout")
            return

        if "password:" in output_text:
            logger.warning("RoMON: peer authentication failed (got second password prompt)")
            await websocket.send_json(
                {
                    "type": "error",
                    "message": "RoMON peer authentication failed — invalid credentials",
                }
            )
            await websocket.close(code=4001, reason="Peer auth failed")
            return

        logger.info(f"RoMON: successfully chained to peer {mac}")

        # Forward the login banner/output to the user's terminal
        if output:
            await websocket.send_json(
                {
                    "type": "output",
                    "data": base64.b64encode(output).decode("ascii"),
                }
            )

        # Notify client that the RoMON session is established
        await websocket.send_json({"type": "status", "connected": True})

        # -- Bridge: forward SSH output to WebSocket -------------------------
        async def _read_loop():
            try:
                while True:
                    data = await process.stdout.read(4096)
                    if not data:
                        logger.info(
                            f"RoMON: SSH stdout closed for peer {mac}"
                        )
                        break
                    if isinstance(data, str):
                        data = data.encode("utf-8", errors="surrogateescape")
                    await websocket.send_json(
                        {
                            "type": "output",
                            "data": base64.b64encode(data).decode("ascii"),
                        }
                    )
            except asyncio.CancelledError:
                raise
            except Exception as e:
                logger.error(f"RoMON: read loop error for peer {mac}: {e}")
                try:
                    await websocket.send_json(
                        {"type": "error", "message": f"SSH read error: {e}"}
                    )
                except Exception:
                    pass

        read_task = asyncio.create_task(_read_loop())

        # -- Bridge: forward WebSocket input to SSH --------------------------
        while True:
            try:
                data = await websocket.receive_text()

                if len(data) > MAX_WS_MESSAGE_SIZE:
                    logger.warning(
                        f"RoMON: WebSocket message too large: {len(data)} bytes"
                    )
                    await websocket.send_json(
                        {"type": "error", "message": "Message too large"}
                    )
                    continue

                message = json.loads(data)
                msg_type = message.get("type")

                if msg_type == "input":
                    input_data = message.get("data", "")
                    try:
                        decoded = base64.b64decode(input_data)
                    except Exception:
                        decoded = input_data.encode("utf-8")
                    process.stdin.write(decoded)

                elif msg_type == "resize":
                    cols = message.get("cols", 120)
                    rows = message.get("rows", 40)
                    process.change_terminal_size(cols, rows)

                elif msg_type == "ping":
                    await websocket.send_json({"type": "pong"})

            except json.JSONDecodeError:
                await websocket.send_json(
                    {"type": "error", "message": "Invalid JSON message"}
                )

    except WebSocketDisconnect:
        logger.debug(
            f"RoMON: WebSocket disconnected for device {device_id}, peer {mac}"
        )
    except asyncio.CancelledError:
        logger.debug(
            f"RoMON: WebSocket cancelled for device {device_id}, peer {mac}"
        )
    except ConnectionError as e:
        logger.debug(
            f"RoMON: connection error for device {device_id}, peer {mac}: "
            f"{type(e).__name__}: {e}"
        )
        try:
            await websocket.send_json(
                {"type": "error", "message": "Connection lost"}
            )
        except Exception:
            pass
    except Exception as e:
        logger.warning(
            f"RoMON: unexpected error for device {device_id}, peer {mac}: "
            f"{type(e).__name__}: {e}"
        )
        try:
            await websocket.send_json(
                {"type": "error", "message": f"Unexpected error: {type(e).__name__}"}
            )
        except Exception:
            pass
    finally:
        # Cancel the read task
        if read_task is not None and not read_task.done():
            read_task.cancel()
            try:
                await read_task
            except asyncio.CancelledError:
                pass

        # Close SSH process and connection
        if process is not None:
            try:
                process.close()
            except Exception:
                pass
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass

        # Notify client that session is closed
        try:
            await websocket.send_json({"type": "status", "connected": False})
        except Exception:
            pass

        # Notify rate limiter
        await ws_rate_limiter.connection_closed(websocket)
