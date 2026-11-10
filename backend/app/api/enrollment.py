"""
Enrollment API - handles device registration, adoption, and enrollment keys.
"""
import json
import logging
import secrets
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status, Request
from app.core.rate_limiter import limiter, RATE_LIMITS

logger = logging.getLogger(__name__)
from pydantic import BaseModel
from sqlalchemy import select, delete, and_, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Device, PendingDevice, EnrollmentKey, ConnectionMode, User, SystemSettings
from app.models.site import Site
from app.models.credential import CredentialSet
from app.api.deps import get_current_user, require_admin
from app.core.mqtt_client import mqtt_client
from app.core.agent_manager import agent_manager
from app.core.system_logger import system_logger
from app.core.device_roles import apply_inferred_role, load_role_overrides, map_netbox_role

router = APIRouter()


# ============== Schemas ==============

class EnrollmentKeyCreate(BaseModel):
    description: str | None = None
    max_uses: int | None = None
    org_id: str = "default"


class EnrollmentKeyResponse(BaseModel):
    id: int
    key: str
    org_id: str
    description: str | None
    uses: int
    max_uses: int | None
    created_at: datetime
    expires_at: datetime | None

    class Config:
        from_attributes = True


class PendingDeviceResponse(BaseModel):
    id: int
    serial: str
    org_id: str
    board: str | None
    version: str | None
    identity: str | None
    architecture: str | None
    first_seen: datetime
    last_seen: datetime
    # NetBox-specific fields
    source: str = "agent"
    netbox_id: int | None = None
    netbox_url: str | None = None
    ip_address: str | None = None
    platform: str | None = None
    netbox_site_name: str | None = None
    netbox_location: str | None = None
    device_role: str | None = None
    # Kea-specific
    mac_address: str | None = None
    ip_source: str | None = None  # "kea" when the address was resolved from a lease

    class Config:
        from_attributes = True


class PendingDeviceListResponse(BaseModel):
    devices: list[PendingDeviceResponse]
    total: int


class AdoptDeviceRequest(BaseModel):
    name: str | None = None


class DeviceResponse(BaseModel):
    id: int
    uuid: str
    serial: str | None
    identity: str | None
    board: str | None
    version: str | None
    connection_mode: str
    status: str
    org_id: str

    class Config:
        from_attributes = True


# ============== Enrollment Keys ==============

@router.post("/keys", response_model=EnrollmentKeyResponse)
async def create_enrollment_key(
    data: EnrollmentKeyCreate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Create a new enrollment key for device registration."""
    key = f"enroll_{secrets.token_hex(16)}"

    enrollment_key = EnrollmentKey(
        key=key,
        org_id=data.org_id,
        description=data.description,
        max_uses=data.max_uses,
    )
    db.add(enrollment_key)
    await db.commit()
    await db.refresh(enrollment_key)

    await system_logger.info(
        category="enrollment",
        message=f"Enrollment key created: {data.description or key[:16] + '...'}",
        details={
            "key_id": enrollment_key.id,
            "org_id": data.org_id,
            "max_uses": data.max_uses,
            "description": data.description,
        },
        user_id=current_user.id if current_user else None,
    )

    return enrollment_key


@router.get("/keys", response_model=List[EnrollmentKeyResponse])
async def list_enrollment_keys(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """List all enrollment keys."""
    result = await db.execute(select(EnrollmentKey).order_by(EnrollmentKey.created_at.desc()))
    return result.scalars().all()


@router.delete("/keys/{key_id}")
@limiter.limit(RATE_LIMITS["delete"])
async def delete_enrollment_key(
    request: Request,
    key_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Delete an enrollment key."""
    result = await db.execute(select(EnrollmentKey).where(EnrollmentKey.id == key_id))
    key = result.scalar_one_or_none()
    if not key:
        raise HTTPException(status_code=404, detail="Enrollment key not found")

    key_desc = key.description or key.key[:16] + "..."
    await db.delete(key)
    await db.commit()

    await system_logger.info(
        category="enrollment",
        message=f"Enrollment key deleted: {key_desc}",
        details={"key_id": key_id, "uses": key.uses},
        user_id=current_user.id if current_user else None,
    )

    return {"message": "Enrollment key deleted"}


# ============== Pending Devices ==============

@router.get("/pending", response_model=PendingDeviceListResponse)
async def list_pending_devices(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    skip: int = 0,
    limit: int = 50,
    source: str | None = None,
    search: str | None = None,
):
    """List devices pending adoption with pagination, optional source filter and search."""
    filters = []
    if source and source != "all":
        filters.append(PendingDevice.source == source)
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            PendingDevice.identity.ilike(term)
            | PendingDevice.serial.ilike(term)
            | PendingDevice.ip_address.ilike(term)
            | PendingDevice.mac_address.ilike(term)
            | PendingDevice.board.ilike(term)
            | PendingDevice.netbox_site_name.ilike(term)
        )

    count_query = select(func.count()).select_from(PendingDevice)
    if filters:
        count_query = count_query.where(*filters)
    total = (await db.execute(count_query)).scalar() or 0

    query = select(PendingDevice).order_by(PendingDevice.last_seen.desc()).offset(skip).limit(min(limit, 200))
    if filters:
        query = query.where(*filters)
    result = await db.execute(query)

    return PendingDeviceListResponse(
        devices=result.scalars().all(),
        total=total,
    )


async def _get_setting(db: AsyncSession, key: str, default: str = "") -> str:
    """Get a setting value from the database."""
    result = await db.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


DEFAULT_CREDENTIAL_NAME = "admin"


def choose_default_credential(configured_id: str | None, sets: list, kind: str, prefer_name: str | None = None):
    """
    Pick the credential set adoption should use for ``kind`` ("api" or "ssh"), in order:

    1. the configured ``<source>_default_<kind>_credential_id`` when it names a set of that kind;
    2. a set of that kind with the same name as the chosen API set (``prefer_name``), so an
       "admin" API set pairs with the "admin" SSH set;
    3. a set of that kind named "admin";
    4. the only set of that kind, when exactly one exists.

    Returns (set or None, reason) — the reason is logged so an unexpected fallback is visible.
    """
    of_kind = [s for s in sets if s.credential_type == kind]
    if configured_id and str(configured_id).strip().isdigit():
        wanted = int(str(configured_id).strip())
        for s in of_kind:
            if s.id == wanted:
                return s, "configured default"
    if prefer_name:
        for s in of_kind:
            if s.name.strip().lower() == prefer_name.strip().lower():
                return s, f"set named like the API set ('{s.name}')"
    for s in of_kind:
        if s.name.strip().lower() == DEFAULT_CREDENTIAL_NAME:
            return s, f"'{DEFAULT_CREDENTIAL_NAME}' set"
    if len(of_kind) == 1:
        return of_kind[0], f"only {kind.upper()} set saved ('{of_kind[0].name}')"
    return None, ("no configured default and no 'admin' set" if of_kind else f"no {kind.upper()} credential sets saved")


async def _get_or_create_site(db: AsyncSession, site_name: str) -> Site | None:
    """Get or create a site by name."""
    if not site_name:
        return None

    result = await db.execute(
        select(Site).where(Site.name == site_name)
    )
    site = result.scalar_one_or_none()

    if not site:
        # Create new site
        site = Site(name=site_name)
        db.add(site)
        await db.flush()
        logger.info(f"Created new site: {site_name}")

    return site


async def adopt_pending(db: AsyncSession, pending: PendingDevice, name: str | None, user_id: int | None) -> Device:
    """
    Turn a pending device into a managed device and commit.

    Shared by the single and bulk adopt endpoints. NetBox and Kea imports become
    direct-mode devices; everything else is an agent. Takes the acting user's id rather
    than the ORM object: a rollback earlier in a bulk run expires session objects, and
    touching an expired attribute from async code raises.
    """
    is_direct_import = pending.source in ("netbox", "kea")
    source = pending.source

    if is_direct_import:
        device = await _adopt_direct_device(db, pending, name)
    else:
        device = await _adopt_agent_device(db, pending, name)

    # Remove from pending
    await db.delete(pending)
    await db.commit()
    await db.refresh(device)

    # Final adoption summary
    details = {
        "serial": device.serial,
        "name": device.name,
        "board": device.board,
        "version": device.version,
        "source": source,
        "connection_mode": device.connection_mode,
    }
    if is_direct_import:
        details["host"] = device.host
        details["api_user"] = device.api_user or "not set"
        details["ssh_user"] = device.ssh_user or "not set"
        details["snmp_enabled"] = device.snmp_enabled
        details["site"] = device.site_id
    else:
        details["agent_connection_type"] = (device.agent_metrics or {}).get("connection_type", "unknown")

    await system_logger.info(
        category="enrollment",
        message=f"Device adoption complete: {device.name or device.serial} ({source}, {device.connection_mode})",
        details=details,
        device_id=device.id,
        user_id=user_id,
    )
    return device


@router.post("/adopt/{serial}", response_model=DeviceResponse)
async def adopt_device(
    serial: str,
    data: AdoptDeviceRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Adopt a pending device, creating it as a managed device."""
    result = await db.execute(
        select(PendingDevice).where(PendingDevice.serial == serial)
    )
    pending = result.scalar_one_or_none()
    if not pending:
        raise HTTPException(status_code=404, detail="Pending device not found")

    device = await adopt_pending(db, pending, data.name, current_user.id if current_user else None)

    return DeviceResponse(
        id=device.id,
        uuid=str(device.uuid),
        serial=device.serial,
        identity=device.identity,
        board=device.board,
        version=device.version,
        connection_mode=device.connection_mode,
        status=device.status,
        org_id=device.org_id,
    )


async def _adopt_direct_device(db: AsyncSession, pending: PendingDevice, name: str | None) -> Device:
    """
    Adopt an imported device (NetBox or Kea) as a direct-mode device.

    Defaults (credential sets, SNMP, terminal, site) come from the `<source>_default_*`
    settings of the pending device's source. The role comes from NetBox's role name or
    from the Kea hostname classification, and is marked authoritative so board
    inference never overrides it.
    """
    source = pending.source  # "netbox" | "kea"
    source_label = "NetBox" if source == "netbox" else "Kea"
    device_label = pending.identity or pending.serial

    # Kea-resolved devices are keyed by MAC; refuse a second adoption of the same hardware
    # (two admins adopting the same row between syncs, or a stale pending row).
    if pending.mac_address:
        dup = (await db.execute(
            select(Device).where(Device.mac_address == pending.mac_address)
        )).scalars().first()
        if dup:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"{device_label} is already adopted as device {dup.id} ({dup.name or dup.identity or dup.host})",
            )

    # A direct-mode device without an address can never be reached; for DHCP-addressed
    # access points the Kea sync fills this in once a matching lease exists.
    if not pending.ip_address:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"{device_label} has no IP address yet (no primary IP in {source_label}"
                   + (" and no matching Kea lease" if source == "netbox" else "") + ")",
        )

    # Per-source default settings
    api_credential_id = await _get_setting(db, f"{source}_default_api_credential_id", "")
    ssh_credential_id = await _get_setting(db, f"{source}_default_ssh_credential_id", "")
    snmp_enabled = await _get_setting(db, f"{source}_default_snmp_enabled", "false") == "true"
    terminal_enabled = await _get_setting(db, f"{source}_default_terminal_enabled", "true") == "true"

    # Credential sets (kept encrypted — the Device model stores encrypted passwords). Each kind
    # falls back from the configured default to the "admin" set, so adoption always ends up with
    # usable API *and* SSH credentials when such sets exist; see choose_default_credential.
    all_sets = list((await db.execute(select(CredentialSet))).scalars().all())
    api_cred, api_reason = choose_default_credential(api_credential_id, all_sets, "api")
    ssh_cred, ssh_reason = choose_default_credential(ssh_credential_id, all_sets, "ssh", prefer_name=api_cred.name if api_cred else None)

    await system_logger.info(
        category="enrollment",
        message=f"Adopting {source_label} device: {device_label} (IP: {pending.ip_address})",
        details={
            "serial": pending.serial,
            "ip_address": pending.ip_address,
            "platform": pending.platform,
            "netbox_site": pending.netbox_site_name,
            "settings": {
                "api_credential": f"{api_cred.name} ({api_cred.username}) via {api_reason}" if api_cred else f"none ({api_reason})",
                "ssh_credential": f"{ssh_cred.name} ({ssh_cred.username}) via {ssh_reason}" if ssh_cred else f"none ({ssh_reason})",
                "snmp_enabled": snmp_enabled,
                "terminal_enabled": terminal_enabled,
            },
        },
    )

    api_user = api_cred.username if api_cred else None
    api_password_encrypted = api_cred.encrypted_password if api_cred else None
    ssh_user = ssh_cred.username if ssh_cred else None
    ssh_password_encrypted = ssh_cred.encrypted_password if ssh_cred else None

    if api_credential_id and api_reason != "configured default":
        await system_logger.warning(
            category="enrollment",
            message=f"Configured default API credential set (id={api_credential_id}) not found or not an API set; used {api_reason} for {device_label}",
            details={"credential_id": api_credential_id, "expected_type": "api"},
        )
    if ssh_credential_id and ssh_reason != "configured default":
        await system_logger.warning(
            category="enrollment",
            message=f"Configured default SSH credential set (id={ssh_credential_id}) not found or not an SSH set; used {ssh_reason} for {device_label}",
            details={"credential_id": ssh_credential_id, "expected_type": "ssh"},
        )

    if not api_user or not api_password_encrypted:
        await system_logger.warning(
            category="enrollment",
            message=f"Device {device_label} will be created WITHOUT API credentials — connection will fail until credentials are added",
        )

    # Site: NetBox devices map their NetBox site by name; Kea devices use the configured default site
    site: Site | None = None
    if source == "netbox":
        site = await _get_or_create_site(db, pending.netbox_site_name)
        if site and pending.netbox_site_name:
            await system_logger.info(
                category="enrollment",
                message=f"Mapped NetBox site '{pending.netbox_site_name}' to site id={site.id} for {device_label}",
            )
    else:
        default_site_id = await _get_setting(db, "kea_default_site_id", "")
        if default_site_id:
            try:
                site = (await db.execute(select(Site).where(Site.id == int(default_site_id)))).scalar_one_or_none()
            except ValueError:
                site = None

    # Role: NetBox role name, or the Kea hostname classification stored at sync time
    if source == "netbox":
        role = map_netbox_role(pending.device_role, await load_role_overrides(db))
        role_source = "netbox" if role else None
    else:
        role = (pending.payload or {}).get("role")
        role_source = "kea" if role else None

    device = Device(
        connection_mode=ConnectionMode.DIRECT.value,
        host=pending.ip_address,
        api_port=8728,
        api_ssl=False,
        api_user=api_user,
        api_password=api_password_encrypted,  # Already encrypted
        ssh_user=ssh_user or api_user,  # Fall back to API user for SSH
        ssh_password=ssh_password_encrypted or api_password_encrypted,  # Already encrypted
        serial=pending.serial,  # Synthetic until fetch_device_info reads the routerboard serial
        board=pending.board,
        identity=pending.identity,
        name=name or pending.identity or pending.serial,
        location=pending.netbox_location,
        org_id=pending.org_id,
        site_id=site.id if site else None,
        adopted_at=datetime.now(timezone.utc),
        status="unknown",  # Will be updated on first health check
        snmp_enabled=snmp_enabled,
        netbox_id=pending.netbox_id if source == "netbox" else None,  # Prevent duplicate NetBox imports
        mac_address=pending.mac_address,  # Prevent duplicate Kea imports; lets the sync follow IP changes
        device_role=pending.device_role,
        role=role,
        role_source=role_source,
        notes=(
            f"Imported from NetBox. Platform: {pending.platform or 'N/A'}"
            if source == "netbox"
            else f"Imported from Kea DHCP lease ({pending.mac_address}). Vendor: {pending.platform or 'N/A'}"
        ),
    )
    db.add(device)
    await db.flush()

    # Auto-fetch device info (version, board, identity) by connecting to the device
    from app.api.devices import fetch_device_info
    fetch_result = await fetch_device_info(device)

    if fetch_result["success"]:
        await system_logger.info(
            category="enrollment",
            message=f"Connected to {device_label} — fetched device info (version: {fetch_result['version']})",
            details={
                "version": fetch_result.get("version"),
                "board": fetch_result.get("board"),
                "architecture": fetch_result.get("architecture"),
                "identity": fetch_result.get("identity"),
            },
            device_id=device.id,
        )
    else:
        await system_logger.warning(
            category="enrollment",
            message=f"Could not connect to {device_label} after adoption: {fetch_result.get('error')}",
            details={"error": fetch_result.get("error"), "ip_address": pending.ip_address},
            device_id=device.id,
        )

    return device


async def _adopt_agent_device(db: AsyncSession, pending: PendingDevice, name: str | None) -> Device:
    """Adopt an agent device as an agent-mode device."""
    device_label = pending.identity or pending.serial

    # Generate device token
    device_token = secrets.token_hex(32)

    # Get connection type from pending device payload (websocket or mqtt)
    connection_type = "mqtt"  # Default for MQTT agents
    if pending.payload and pending.payload.get("connection_type"):
        connection_type = pending.payload.get("connection_type")

    await system_logger.info(
        category="enrollment",
        message=f"Adopting agent device: {device_label} (type: {connection_type})",
        details={
            "serial": pending.serial,
            "board": pending.board,
            "version": pending.version,
            "architecture": pending.architecture,
            "connection_type": connection_type,
        },
    )

    # Check if a device with this serial already exists (re-adoption scenario)
    existing_result = await db.execute(
        select(Device).where(
            and_(
                Device.serial == pending.serial,
                Device.connection_mode == ConnectionMode.AGENT.value
            )
        )
    )
    existing_device = existing_result.scalars().first()

    if existing_device:
        # Update existing device with new token and info
        device = existing_device
        device.device_token = device_token
        device.board = pending.board
        device.version = pending.version
        device.identity = pending.identity
        device.architecture = pending.architecture
        apply_inferred_role(device)
        device.name = name or pending.identity or pending.serial
        device.adopted_at = datetime.now(timezone.utc)
        device.status = "online"
        device.last_seen = pending.last_seen
        device.agent_metrics = {"connection_type": connection_type}
        await system_logger.info(
            category="enrollment",
            message=f"Re-adopting existing device {device_label} (id={device.id})",
            details={"device_id": device.id, "serial": pending.serial},
            device_id=device.id,
        )
    else:
        # Create new adopted device
        device = Device(
            connection_mode=ConnectionMode.AGENT.value,
            serial=pending.serial,
            board=pending.board,
            version=pending.version,
            identity=pending.identity,
            architecture=pending.architecture,
            name=name or pending.identity or pending.serial,
            org_id=pending.org_id,
            device_token=device_token,
            mqtt_client_id=pending.serial,
            adopted_at=datetime.now(timezone.utc),
            status="online",  # Assume online since it just registered
            last_seen=pending.last_seen,
            agent_metrics={"connection_type": connection_type},
        )
        apply_inferred_role(device)
        db.add(device)

    await db.flush()

    # Notify agent about adoption
    if connection_type == "websocket":
        # Send via WebSocket for container agents
        await agent_manager.mark_adopted(device.serial, device.id, device_token)
        await system_logger.info(
            category="enrollment",
            message=f"Sent adoption notification via WebSocket to {device_label}",
            device_id=device.id,
        )
    else:
        # Publish to MQTT for MQTT agents
        adoption_topic = f"rosctl/{device.org_id}/devices/{device.serial}/adoption"
        adoption_payload = json.dumps({
            "device_id": str(device.uuid),
            "device_token": device_token,
            "adopted": True,
            "name": device.name,
        })
        try:
            await mqtt_client.publish(adoption_topic, adoption_payload, qos=1)
            await system_logger.info(
                category="enrollment",
                message=f"Sent adoption notification via MQTT to {device_label}",
                details={"topic": adoption_topic},
                device_id=device.id,
            )
        except Exception as e:
            await system_logger.error(
                category="enrollment",
                message=f"Failed to send MQTT adoption notification to {device_label}: {e}",
                details={"topic": adoption_topic, "error": str(e)},
                device_id=device.id,
            )

    return device


@router.delete("/reject/{serial}")
async def reject_device(
    serial: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Reject and remove a pending device."""
    result = await db.execute(
        select(PendingDevice).where(PendingDevice.serial == serial)
    )
    pending = result.scalar_one_or_none()
    if not pending:
        raise HTTPException(status_code=404, detail="Pending device not found")

    await db.delete(pending)
    await db.commit()

    await system_logger.info(
        category="enrollment",
        message=f"Device rejected: {serial}",
        details={"serial": serial, "board": pending.board, "identity": pending.identity},
        user_id=current_user.id if current_user else None,
    )

    return {"message": f"Device {serial} rejected and removed"}


# ============== Bulk adopt / reject ==============

class BulkSerialsRequest(BaseModel):
    serials: list[str]


class BulkActionResult(BaseModel):
    serial: str
    success: bool
    device_id: int | None = None
    name: str | None = None
    error: str | None = None


class BulkActionResponse(BaseModel):
    succeeded: int
    failed: int
    results: list[BulkActionResult]


# Adoption contacts every device (RouterOS API connect per device), so it is capped lower than reject
MAX_BULK_ADOPT = 50
MAX_BULK_REJECT = 200


@router.post("/adopt-bulk", response_model=BulkActionResponse)
async def adopt_devices_bulk(
    data: BulkSerialsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """
    Adopt several pending devices (at most MAX_BULK_ADOPT per call). Each device is committed
    on its own, so one failure (unreachable, no address, bad credentials) does not undo the
    others. Names default to the device identity, as in the single adopt.
    """
    serials = list(dict.fromkeys(s.strip() for s in data.serials if s and s.strip()))[:MAX_BULK_ADOPT]
    user_id = current_user.id if current_user else None  # read before any rollback can expire the object
    results: list[BulkActionResult] = []

    for serial in serials:
        pending = (await db.execute(
            select(PendingDevice).where(PendingDevice.serial == serial)
        )).scalar_one_or_none()
        if not pending:
            results.append(BulkActionResult(serial=serial, success=False, error="Pending device not found"))
            continue
        try:
            device = await adopt_pending(db, pending, None, user_id)
            results.append(BulkActionResult(serial=serial, success=True, device_id=device.id, name=device.name))
        except HTTPException as e:
            await db.rollback()
            results.append(BulkActionResult(serial=serial, success=False, error=str(e.detail)))
        except Exception as e:  # noqa: BLE001 - keep going with the rest of the batch
            await db.rollback()
            # Full detail (which may include SQL parameters) stays in the server log
            logger.exception(f"Bulk adopt failed for {serial}")
            results.append(BulkActionResult(serial=serial, success=False, error=f"Adoption failed ({type(e).__name__}); see the backend log"))

    succeeded = sum(1 for r in results if r.success)
    await system_logger.info(
        category="enrollment",
        message=f"Bulk adoption: {succeeded} adopted, {len(results) - succeeded} failed",
        details={"requested": len(serials), "failed": [r.serial for r in results if not r.success]},
        user_id=user_id,
    )
    return BulkActionResponse(succeeded=succeeded, failed=len(results) - succeeded, results=results)


@router.post("/reject-bulk", response_model=BulkActionResponse)
async def reject_devices_bulk(
    data: BulkSerialsRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Reject and remove several pending devices (at most MAX_BULK_REJECT per call)."""
    serials = list(dict.fromkeys(s.strip() for s in data.serials if s and s.strip()))[:MAX_BULK_REJECT]
    user_id = current_user.id if current_user else None
    rows = (await db.execute(
        select(PendingDevice).where(PendingDevice.serial.in_(serials))
    )).scalars().all()
    found = {p.serial: p for p in rows}

    results: list[BulkActionResult] = []
    for serial in serials:
        pending = found.get(serial)
        if not pending:
            results.append(BulkActionResult(serial=serial, success=False, error="Pending device not found"))
            continue
        await db.delete(pending)
        results.append(BulkActionResult(serial=serial, success=True, name=pending.identity))
    await db.commit()

    succeeded = sum(1 for r in results if r.success)
    await system_logger.info(
        category="enrollment",
        message=f"Bulk reject: {succeeded} removed, {len(results) - succeeded} not found",
        details={"serials": [r.serial for r in results if r.success]},
        user_id=user_id,
    )
    return BulkActionResponse(succeeded=succeeded, failed=len(results) - succeeded, results=results)


# ============== Validation Endpoint (for agents) ==============

class ValidateEnrollmentRequest(BaseModel):
    enrollment_key: str
    serial: str


class ValidateEnrollmentResponse(BaseModel):
    valid: bool
    org_id: str | None = None
    message: str


@router.post("/validate", response_model=ValidateEnrollmentResponse)
@limiter.limit(RATE_LIMITS["enrollment_validate"])
async def validate_enrollment(
    request: Request,
    data: ValidateEnrollmentRequest,
    db: AsyncSession = Depends(get_db),
):
    """Validate an enrollment key (used by agents during registration)."""
    result = await db.execute(
        select(EnrollmentKey).where(EnrollmentKey.key == data.enrollment_key)
    )
    key = result.scalar_one_or_none()

    if not key:
        return ValidateEnrollmentResponse(
            valid=False,
            message="Invalid enrollment key"
        )

    # Check expiry
    if key.expires_at and key.expires_at < datetime.now(timezone.utc):
        return ValidateEnrollmentResponse(
            valid=False,
            message="Enrollment key expired"
        )

    # Check max uses
    if key.max_uses and key.uses >= key.max_uses:
        return ValidateEnrollmentResponse(
            valid=False,
            message="Enrollment key usage limit reached"
        )

    # Checking a key is not a use of it: only a registration counts against max_uses
    # (the agent WebSocket handler increments it). Counting here let any unauthenticated
    # caller exhaust a key.
    return ValidateEnrollmentResponse(
        valid=True,
        org_id=key.org_id,
        message="Valid enrollment key"
    )
