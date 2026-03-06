import asyncio
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select, delete
import routeros_api

import logging

from app.api.deps import DB, CurrentUser
from app.api.devices import (
    get_api_connection,
    execute_agent_fetch,
    sanitize_error_message,
)
from app.models import Device
from app.models.romon_peer import RomonPeer
from app.schemas.romon import RomonPeerResponse, RomonPeerListResponse
from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)

router = APIRouter()


def _parse_romon_peers(raw_data: list[dict], device_id: int) -> list[dict]:
    """
    Parse raw RoMON discover output into normalized peer dicts.

    RouterOS API returns kebab-case keys; we normalize to snake_case.
    The active flag may appear in a `.flags` field (e.g., 'X' for inactive)
    or as a separate key.
    """
    peers = []
    for item in raw_data:
        # Normalize keys: kebab-case -> snake_case
        norm = {k.replace("-", "_"): v for k, v in item.items()}

        # Determine active status
        # RouterOS flags: empty or no 'X' means active
        flags = norm.get(".flags", norm.get("flags", ""))
        is_active = "X" not in str(flags) if flags else True
        # Also check for an explicit 'active' key
        if "active" in norm:
            is_active = str(norm["active"]).lower() in ("true", "yes", "1")

        # Parse integer fields safely
        def safe_int(val):
            if val is None:
                return None
            try:
                return int(val)
            except (ValueError, TypeError):
                return None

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

    # ---- Direct mode ----
    else:
        def _discover_sync():
            connection = get_api_connection(device)
            api = connection.get_api()
            try:
                resource = api.get_resource("/tool/romon/discover")
                data = resource.get()
                # Normalize keys in thread to avoid blocking event loop
                result_data = []
                for item in data:
                    normalized = {k.replace("-", "_"): v for k, v in item.items()}
                    result_data.append(normalized)
                return result_data
            finally:
                connection.disconnect()

        try:
            raw_data = await asyncio.to_thread(_discover_sync)

            # Update device status on successful connection
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            await db.commit()

        except routeros_api.exceptions.RouterOsApiConnectionError as e:
            error_msg = sanitize_error_message(str(e))
            await system_logger.error(
                category="romon",
                message="RoMON discovery failed - API connection error",
                details={"error": error_msg},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"API connection error: {error_msg}",
            )
        except routeros_api.exceptions.RouterOsApiCommunicationError as e:
            error_msg = sanitize_error_message(str(e))
            # Check for RoMON not enabled
            if "no such command" in error_msg.lower():
                error_msg = (
                    "RoMON is not enabled or not available on this device. "
                    "Enable it under /tool/romon in RouterOS."
                )
            await system_logger.error(
                category="romon",
                message="RoMON discovery failed - API communication error",
                details={"error": error_msg},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"API communication error: {error_msg}",
            )
        except (ConnectionError, TimeoutError, OSError) as e:
            logger.debug(f"Device {device_id} RoMON discover failed: {type(e).__name__}: {e}")
            await system_logger.error(
                category="romon",
                message=f"RoMON discovery failed - connection error: {type(e).__name__}",
                details={"error_type": type(e).__name__},
                device_id=device.id,
                user_id=current_user.id if current_user else None,
            )
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Connection error: {type(e).__name__}",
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
