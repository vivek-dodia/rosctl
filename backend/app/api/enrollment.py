"""
Enrollment API - handles device registration, adoption, and enrollment keys.
"""
import json
import logging
import secrets
from datetime import datetime, timezone
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status

logger = logging.getLogger(__name__)
from pydantic import BaseModel
from sqlalchemy import select, delete, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import Device, PendingDevice, EnrollmentKey, ConnectionMode, User, SystemSettings
from app.models.site import Site
from app.models.credential import CredentialSet
from app.api.deps import get_current_user, require_admin
from app.core.mqtt_client import mqtt_client
from app.core.agent_manager import agent_manager
from app.core.system_logger import system_logger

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

    class Config:
        from_attributes = True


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
async def delete_enrollment_key(
    key_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Delete an enrollment key."""
    result = await db.execute(select(EnrollmentKey).where(EnrollmentKey.id == key_id))
    key = result.scalar_one_or_none()
    if not key:
        raise HTTPException(status_code=404, detail="Enrollment key not found")

    await db.delete(key)
    await db.commit()
    return {"message": "Enrollment key deleted"}


# ============== Pending Devices ==============

@router.get("/pending", response_model=List[PendingDeviceResponse])
async def list_pending_devices(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """List all devices pending adoption."""
    result = await db.execute(
        select(PendingDevice).order_by(PendingDevice.last_seen.desc())
    )
    return result.scalars().all()


async def _get_setting(db: AsyncSession, key: str, default: str = "") -> str:
    """Get a setting value from the database."""
    result = await db.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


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


@router.post("/adopt/{serial}", response_model=DeviceResponse)
async def adopt_device(
    serial: str,
    data: AdoptDeviceRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Adopt a pending device, creating it as a managed device."""
    # Find pending device
    result = await db.execute(
        select(PendingDevice).where(PendingDevice.serial == serial)
    )
    pending = result.scalar_one_or_none()
    if not pending:
        raise HTTPException(status_code=404, detail="Pending device not found")

    # Check if this is a NetBox device
    is_netbox = pending.source == "netbox"

    if is_netbox:
        # NetBox device: create as direct mode with IP address
        device = await _adopt_netbox_device(db, pending, data.name)
    else:
        # Agent device: create as agent mode
        device = await _adopt_agent_device(db, pending, data.name)

    # Remove from pending
    await db.delete(pending)
    await db.commit()
    await db.refresh(device)

    # Log adoption
    await system_logger.info(
        category="enrollment",
        message=f"Device adopted: {device.name or device.serial}",
        details={
            "serial": device.serial,
            "name": device.name,
            "board": device.board,
            "version": device.version,
            "source": pending.source,
            "connection_mode": device.connection_mode,
        },
        device_id=device.id,
        user_id=current_user.id if current_user else None,
    )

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


async def _adopt_netbox_device(db: AsyncSession, pending: PendingDevice, name: str | None) -> Device:
    """Adopt a NetBox device as a direct-mode device."""
    # Get NetBox default settings
    api_credential_id = await _get_setting(db, "netbox_default_api_credential_id", "")
    ssh_credential_id = await _get_setting(db, "netbox_default_ssh_credential_id", "")
    snmp_enabled = await _get_setting(db, "netbox_default_snmp_enabled", "false") == "true"
    terminal_enabled = await _get_setting(db, "netbox_default_terminal_enabled", "true") == "true"

    # Get credentials if specified (keep encrypted - Device model expects encrypted passwords)
    api_user = None
    api_password_encrypted = None
    ssh_user = None
    ssh_password_encrypted = None

    if api_credential_id:
        try:
            cred_result = await db.execute(
                select(CredentialSet).where(
                    and_(
                        CredentialSet.id == int(api_credential_id),
                        CredentialSet.credential_type == "api"
                    )
                )
            )
            cred = cred_result.scalar_one_or_none()
            if cred:
                api_user = cred.username
                api_password_encrypted = cred.encrypted_password  # Keep encrypted
        except (ValueError, Exception) as e:
            logger.warning(f"Failed to load API credential {api_credential_id}: {e}")

    if ssh_credential_id:
        try:
            cred_result = await db.execute(
                select(CredentialSet).where(
                    and_(
                        CredentialSet.id == int(ssh_credential_id),
                        CredentialSet.credential_type == "ssh"
                    )
                )
            )
            cred = cred_result.scalar_one_or_none()
            if cred:
                ssh_user = cred.username
                ssh_password_encrypted = cred.encrypted_password  # Keep encrypted
        except (ValueError, Exception) as e:
            logger.warning(f"Failed to load SSH credential {ssh_credential_id}: {e}")

    # Get or create site from NetBox site name
    site = await _get_or_create_site(db, pending.netbox_site_name)

    # Create the device
    device = Device(
        connection_mode=ConnectionMode.DIRECT.value,
        host=pending.ip_address,
        api_port=8728,
        api_ssl=False,
        api_user=api_user,
        api_password=api_password_encrypted,  # Already encrypted
        ssh_user=ssh_user or api_user,  # Fall back to API user for SSH
        ssh_password=ssh_password_encrypted or api_password_encrypted,  # Already encrypted
        serial=pending.serial,
        board=pending.board,
        identity=pending.identity,
        name=name or pending.identity or pending.serial,
        location=pending.netbox_location,
        org_id=pending.org_id,
        site_id=site.id if site else None,
        adopted_at=datetime.now(timezone.utc),
        status="unknown",  # Will be updated on first health check
        snmp_enabled=snmp_enabled,
        notes=f"Imported from NetBox. Platform: {pending.platform or 'N/A'}",
    )
    db.add(device)
    await db.flush()

    # Auto-fetch device info (version, board, identity) by connecting to the device
    # This uses the same function as manual device creation for consistency
    from app.api.devices import fetch_device_info
    fetch_result = await fetch_device_info(device)

    if fetch_result["success"]:
        logger.info(f"Adopted NetBox device {pending.identity} (IP: {pending.ip_address}) - fetched version={fetch_result['version']}")
    else:
        logger.warning(f"Adopted NetBox device {pending.identity} (IP: {pending.ip_address}) - could not fetch device info: {fetch_result.get('error')}")

    return device


async def _adopt_agent_device(db: AsyncSession, pending: PendingDevice, name: str | None) -> Device:
    """Adopt an agent device as an agent-mode device."""
    # Generate device token
    device_token = secrets.token_hex(32)

    # Get connection type from pending device payload (websocket or mqtt)
    connection_type = "mqtt"  # Default for MQTT agents
    if pending.payload and pending.payload.get("connection_type"):
        connection_type = pending.payload.get("connection_type")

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
        device.name = name or pending.identity or pending.serial
        device.adopted_at = datetime.now(timezone.utc)
        device.status = "online"
        device.last_seen = pending.last_seen
        device.agent_metrics = {"connection_type": connection_type}
        logger.info(f"Re-adopting existing device {pending.serial} (id={device.id})")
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
        db.add(device)

    await db.flush()

    # Notify agent about adoption
    if connection_type == "websocket":
        # Send via WebSocket for container agents
        await agent_manager.mark_adopted(device.serial, device.id, device_token)
        logger.info(f"Sent adoption via WebSocket to {device.serial}")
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
            logger.info(f"Published adoption confirmation to {adoption_topic}")
        except Exception as e:
            logger.warning(f"Failed to publish adoption confirmation: {e}")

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


# ============== Validation Endpoint (for agents) ==============

class ValidateEnrollmentRequest(BaseModel):
    enrollment_key: str
    serial: str


class ValidateEnrollmentResponse(BaseModel):
    valid: bool
    org_id: str | None = None
    message: str


@router.post("/validate", response_model=ValidateEnrollmentResponse)
async def validate_enrollment(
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

    # Increment usage
    key.uses += 1
    await db.commit()

    return ValidateEnrollmentResponse(
        valid=True,
        org_id=key.org_id,
        message="Valid enrollment key"
    )
