import asyncio
import json
import uuid
from typing import Optional
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Query, status, Request
from sqlalchemy import select, func
from sqlalchemy.orm import selectinload
import routeros_api

from typing import Annotated
from fastapi import Depends
from app.api.deps import DB, CurrentUser, CurrentAdmin, require_write_permission
from app.models import User
from app.core.security import encrypt_credential, decrypt_credential
from app.core.kea_client import normalize_mac
from app.core.device_roles import apply_inferred_role
from app.core.rate_limiter import limiter, RATE_LIMITS
from app.core.permissions import user_may_write_resource
from app.core.routeros_pool import device_pool_key, routeros_pool
from app.core.transports import MQTT_DISABLED_REASON, transports
from app.models import Device, DeviceCommand, CommandStatus, Site
from app.models.credential import CredentialSet
from app.schemas import (
    DeviceCreate,
    DeviceUpdate,
    DeviceResponse,
    DeviceList,
    DeviceTestResult,
)
from pydantic import BaseModel
import re


import logging

from app.core.system_logger import system_logger

logger = logging.getLogger(__name__)


def sanitize_error_message(error: str) -> str:
    """
    Remove sensitive information (passwords, credentials) from error messages.
    RouterOS API errors often include the full command with credentials.
    """
    # Remove password from login command errors
    # Pattern: =password=<anything> until space or quote or end
    sanitized = re.sub(r'=password=[^\s\'"]+', '=password=***', error)

    # Also handle password in other formats
    sanitized = re.sub(r'password=[^\s\'"]+', 'password=***', sanitized)
    sanitized = re.sub(r"password='[^']*'", "password='***'", sanitized)
    sanitized = re.sub(r'password="[^"]*"', 'password="***"', sanitized)

    # Extract just the error message if it's a RouterOS error format
    # e.g., "invalid user name or password (6)" from full error
    auth_error_match = re.search(r'(invalid user name or password.*?)\)?(?:\s|$|\'|")', sanitized, re.IGNORECASE)
    if auth_error_match:
        return "Authentication failed: invalid user name or password"

    # Check for common connection errors and simplify
    if "connection refused" in sanitized.lower():
        return "Connection refused - check host and port"
    if "timed out" in sanitized.lower() or "timeout" in sanitized.lower():
        return "Connection timed out - device may be unreachable"
    if "no route to host" in sanitized.lower():
        return "No route to host - check network connectivity"

    # Detect "no such command prefix" - package/feature not available
    if "no such command prefix" in sanitized.lower():
        cmd_match = re.search(r"executing command b?'/?([^'/]+)", sanitized)
        feature = cmd_match.group(1) if cmd_match else None
        if feature:
            return f"Feature not available: /{feature} is not supported on this device. The required package may not be installed."
        return "Feature not available on this device. The required package may not be installed."

    return sanitized


class RouterOSCommand(BaseModel):
    command: str


class RouterOSResponse(BaseModel):
    success: bool
    data: list[dict] | None = None
    error: str | None = None


router = APIRouter()


def device_to_response(device: Device, site_name: str | None = None) -> DeviceResponse:
    """Convert a Device model to a DeviceResponse with computed fields."""
    # Terminal is enabled only if SSH password is explicitly set
    # This means the user explicitly enabled SSH terminal for this device
    # For agent mode devices, terminal is always enabled via command queue
    is_agent_mode = device.connection_mode == "agent"
    terminal_enabled = is_agent_mode or bool(device.ssh_password)

    # Get site_name from relationship if not provided
    if site_name is None and device.site:
        site_name = device.site.name

    return DeviceResponse(
        id=device.id,
        uuid=device.uuid,
        connection_mode=device.connection_mode or "direct",
        host=device.host,
        api_port=device.api_port,
        api_ssl=device.api_ssl,
        api_user=device.api_user,
        ssh_port=device.ssh_port,
        ssh_user=device.ssh_user,
        name=device.name,
        location=device.location,
        tags=device.tags,
        group=device.group,
        site_id=device.site_id,
        notes=device.notes,
        identity=device.identity,
        board=device.board,
        serial=device.serial,
        version=device.version,
        architecture=device.architecture,
        status=device.status,
        last_seen=device.last_seen,
        created_at=device.created_at,
        updated_at=device.updated_at,
        terminal_enabled=terminal_enabled,
        org_id=device.org_id,
        agent_metrics=device.agent_metrics,
        site_name=site_name,
        device_role=device.device_role,
        netbox_status=device.netbox_status,
        role=device.role,
        role_source=device.role_source,
        mac_address=device.mac_address,
        # SNMP fields
        snmp_enabled=device.snmp_enabled,
        snmp_use_custom=device.snmp_use_custom,
        snmp_version=device.snmp_version,
        snmp_port=device.snmp_port,
        snmp_community_set=bool(device.snmp_community),
    )


def _fetch_device_info_sync(host, api_user, password, api_port, api_ssl, api_ssl_verify) -> dict:
    """Synchronous helper to fetch device info via RouterOS API (runs in thread)."""
    result = {
        "success": False,
        "identity": None,
        "version": None,
        "board": None,
        "architecture": None,
        "serial": None,
        "error": None,
    }

    try:
        connection = routeros_api.RouterOsApiPool(
            host,
            username=api_user,
            password=password,
            port=api_port or 8728,
            use_ssl=api_ssl or False,
            ssl_verify=api_ssl_verify,
            plaintext_login=True,
        )
        api = connection.get_api()

        try:
            identity_resource = api.get_resource("/system/identity")
            identity_result = identity_resource.get()
            if identity_result:
                result["identity"] = identity_result[0].get("name")
        except Exception:
            pass

        try:
            resource = api.get_resource("/system/resource")
            resource_result = resource.get()
            if resource_result:
                res = resource_result[0]
                version = res.get("version", "")
                result["version"] = version.split()[0] if version else None
                result["board"] = res.get("board-name")
                result["architecture"] = res.get("architecture-name")
        except Exception:
            pass

        # Hardware serial (absent on CHR/x86). Imported devices start with a synthetic
        # serial and the /resource safety guard compares against this value.
        try:
            rb = api.get_resource("/system/routerboard").get()
            if rb:
                result["serial"] = rb[0].get("serial-number") or None
        except Exception:
            pass

        # Interface MACs: lets DHCP option-82 remote-ids (the relay's MAC) and WiFi
        # registration tables be mapped back to this device
        try:
            result["interface_macs"] = sorted({
                m for m in (normalize_mac(row.get("mac-address")) for row in api.get_resource("/interface").get())
                if m and m != "00:00:00:00:00:00"  # loopback / unbound bridges report all zeros
            })
        except Exception:
            pass

        connection.disconnect()
        result["success"] = True

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        result["error"] = sanitize_error_message(str(e))
        result["_status"] = "offline"
    except Exception as e:
        result["error"] = str(e)
        result["_status"] = "unknown"

    return result


async def fetch_device_info(device: Device) -> dict:
    """Fetch system info from a direct-mode device and update the device record.

    This connects to the device via RouterOS API and retrieves:
    - identity (from /system/identity)
    - version, board, architecture (from /system/resource)

    Returns a dict with the fetched info, or error details if connection failed.
    The device object is updated in place but NOT committed to DB.
    """
    if not device.host or not device.api_user or not device.api_password:
        return {
            "success": False, "identity": None, "version": None,
            "board": None, "architecture": None, "error": "Missing host or credentials",
        }

    password = decrypt_credential(device.api_password)

    result = await asyncio.to_thread(
        _fetch_device_info_sync,
        device.host, device.api_user, password,
        device.api_port, device.api_ssl, device.api_ssl_verify,
    )

    # Update device object from thread result
    if result["success"]:
        if result["identity"]:
            device.identity = result["identity"]
        if result["version"]:
            device.version = result["version"]
        if result["board"]:
            device.board = result["board"]
            apply_inferred_role(device)
        if result.get("architecture"):
            device.architecture = result["architecture"]
        # Replace an empty or synthetic (netbox_/kea_) serial with the real one so the
        # /resource identity guard can verify the device instead of aborting.
        real_serial = result.get("serial")
        if real_serial and (not device.serial or device.serial.startswith(("netbox_", "kea_"))):
            device.serial = real_serial
        if result.get("interface_macs"):
            device.interface_macs = result["interface_macs"]
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        logger.info(f"Fetched device info for {device.host}: identity={result['identity']}, version={result['version']}, board={result['board']}")
    elif result.get("_status") == "offline":
        device.status = "offline"
        logger.warning(f"Failed to connect to device {device.host}: {result['error']}")
    else:
        device.status = "unknown"
        logger.warning(f"Failed to fetch device info for {device.host}: {result['error']}")

    return result


# A device NetBox marks as anything but "active" (planned, staged, decommissioning, offline,
# inventory, failed) is not expected to answer, so it must not be reported as an outage.
# Devices rosctl has no NetBox status for count as in service.
IN_SERVICE_STATUS = "active"
STATUS_FILTER_NOT_IN_SERVICE = "inactive"
IN_SERVICE = func.coalesce(func.lower(func.nullif(func.trim(Device.netbox_status), "")), IN_SERVICE_STATUS) == IN_SERVICE_STATUS


def is_in_service(netbox_status: str | None) -> bool:
    """Python twin of the IN_SERVICE SQL expression."""
    return (netbox_status or "").strip().lower() in ("", IN_SERVICE_STATUS)


def summarize_status_counts(rows) -> dict[str, int]:
    """Fold (status, connection_mode, in_service, count) rows into the dashboard figures.

    Devices that are not in service are counted once, as `inactive`, and left out of
    online / offline / unknown so a planned or decommissioned device never shows as down.
    """
    out = {"total": 0, "online": 0, "offline": 0, "unknown": 0, "inactive": 0, "agent": 0, "direct": 0}
    for row_status, row_mode, in_service, cnt in rows:
        out["total"] += cnt
        out["agent" if row_mode == "agent" else "direct"] += cnt
        if not in_service:
            out["inactive"] += cnt
        elif row_status == "online":
            out["online"] += cnt
        elif row_status == "offline":
            out["offline"] += cnt
        else:
            out["unknown"] += cnt
    return out


def get_api_connection(device: Device):
    """Create a RouterOS API connection to a device."""
    password = decrypt_credential(device.api_password) if device.api_password else ""

    connection = routeros_api.RouterOsApiPool(
        host=device.host,
        port=device.api_port,
        username=device.api_user,
        password=password,
        use_ssl=device.api_ssl,
        ssl_verify=device.api_ssl_verify,
        plaintext_login=True,
    )
    return connection


# Sort keys the device list accepts, mapped to columns. "name" sorts by what the table shows
# (identity, then name, then host); "site" needs the Site join added below.
DEVICE_SORT_COLUMNS = {
    "name": func.lower(func.coalesce(Device.identity, Device.name, Device.host)),
    "host": Device.host,
    "status": Device.status,
    "last_seen": Device.last_seen,
    "created_at": Device.created_at,
    "role": func.lower(Device.device_role),
    "board": Device.board,
    "version": Device.version,
    "site": func.lower(Site.name),
    "location": Device.location,
}
DEVICE_LIST_MAX_LIMIT = 200

# What the UI shows and filters as "role": the device's NetBox role name, exactly as set in NetBox
# (Kea imports carry "Access Point"/"CPE" there). Devices with no NetBox role form one bucket,
# "unassigned". The normalized `role` column is never shown; it only drives behaviour (Simple
# view, ping cadence, Kea checks). Matching is case-insensitive so a role renamed in NetBox does
# not split into two entries while older devices still carry the previous spelling.
DISPLAY_ROLE = func.nullif(func.trim(Device.device_role), "")
ROLE_FILTER_UNASSIGNED = "unassigned"


def display_role_filter(value: str):
    """SQL condition for a display-role filter value; 'unassigned' = no NetBox role."""
    if value == ROLE_FILTER_UNASSIGNED:
        return DISPLAY_ROLE.is_(None)
    return func.lower(DISPLAY_ROLE) == value.strip().lower()


def merge_role_counts(rows) -> dict[str, int]:
    """
    (device_role, count) rows → {display name: count}, folding case variants together. The
    spelling with the most devices wins (ties: alphabetical) so the label is the current one.
    """
    by_key: dict[str, dict[str, int]] = {}
    for name, count in rows:
        key = (name or "").strip().lower() or ROLE_FILTER_UNASSIGNED
        label = (name or "").strip() or ROLE_FILTER_UNASSIGNED
        by_key.setdefault(key, {})
        by_key[key][label] = by_key[key].get(label, 0) + int(count)
    merged: dict[str, int] = {}
    for variants in by_key.values():
        label = sorted(variants.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        merged[label] = sum(variants.values())
    return merged


@router.get("", response_model=DeviceList)
async def list_devices(
    db: DB,
    current_user: CurrentUser,
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=DEVICE_LIST_MAX_LIMIT),
    status_filter: str | None = None,
    group: str | None = None,
    site_id: int | None = None,
    search: str | None = Query(None, max_length=100),
    role: str | None = Query(None, max_length=100, description="Exact NetBox role name (case-insensitive), a normalized class for devices without one, or 'unassigned'"),
    sort: str = Query("created_at", pattern="^(name|host|status|last_seen|created_at|role|board|version|site|location)$"),
    order: str = Query("desc", pattern="^(asc|desc)$"),
):
    """
    List devices, paginated and sorted server-side.

    `role` filters on the display role — the device's exact NetBox role name when it has one,
    otherwise its normalized class. `role_counts` covers the status / site / search filter but
    ignores `role`, so the dropdown can show every role present in the view with its count.
    """
    base = select(Device).outerjoin(Site, Site.id == Device.site_id)

    if status_filter == STATUS_FILTER_NOT_IN_SERVICE:
        base = base.where(~IN_SERVICE)
    elif status_filter:
        # Online / offline / unknown describe devices that are meant to be running
        base = base.where(Device.status == status_filter, IN_SERVICE)
    if group:
        base = base.where(Device.group == group)
    if site_id is not None:
        base = base.where(Device.site_id == site_id)
    if search:
        search_pattern = f"%{search}%"
        base = base.where(
            (Device.name.ilike(search_pattern))
            | (Device.host.ilike(search_pattern))
            | (Device.identity.ilike(search_pattern))
            | (Device.serial.ilike(search_pattern))
            | (Device.board.ilike(search_pattern))
        )

    # Role counts over the view before the role filter (for the dropdown)
    view_ids = base.with_only_columns(Device.id)
    role_rows = (await db.execute(
        select(DISPLAY_ROLE, func.count()).where(Device.id.in_(view_ids)).group_by(DISPLAY_ROLE)
    )).all()
    role_counts = merge_role_counts(role_rows)

    query = base
    if role:
        query = query.where(display_role_filter(role))

    total = (await db.execute(select(func.count()).select_from(query.with_only_columns(Device.id).subquery()))).scalar() or 0

    column = DEVICE_SORT_COLUMNS[sort]
    ordering = column.desc().nulls_last() if order == "desc" else column.asc().nulls_last()
    query = query.options(selectinload(Device.site)).order_by(ordering, Device.id).offset(skip).limit(limit)
    devices = (await db.execute(query)).scalars().all()

    return DeviceList(devices=[device_to_response(d) for d in devices], total=total, role_counts=role_counts)


@router.post("", response_model=DeviceResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit(RATE_LIMITS["device_create"])
async def create_device(request: Request, device_data: DeviceCreate, db: DB, current_user: CurrentAdmin):
    """Add a new device. Requires admin or superuser role."""
    # Check if device with same host already exists
    result = await db.execute(select(Device).where(Device.host == device_data.host))
    if result.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Device with host {device_data.host} already exists",
        )

    # Resolve API credentials from credential set or manual entry
    api_user = device_data.api_user
    api_password = device_data.api_password

    if device_data.api_credential_id:
        cred_result = await db.execute(
            select(CredentialSet).where(CredentialSet.id == device_data.api_credential_id)
        )
        api_cred = cred_result.scalar_one_or_none()
        if not api_cred:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="API credential set not found",
            )
        api_user = api_cred.username
        api_password = decrypt_credential(api_cred.encrypted_password)

    # Resolve SSH credentials from credential set or manual entry
    ssh_user = device_data.ssh_user
    ssh_password = device_data.ssh_password

    if device_data.ssh_credential_id:
        cred_result = await db.execute(
            select(CredentialSet).where(CredentialSet.id == device_data.ssh_credential_id)
        )
        ssh_cred = cred_result.scalar_one_or_none()
        if not ssh_cred:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="SSH credential set not found",
            )
        ssh_user = ssh_cred.username
        ssh_password = decrypt_credential(ssh_cred.encrypted_password)

    # Validate site_id if provided
    if device_data.site_id:
        site_result = await db.execute(select(Site).where(Site.id == device_data.site_id))
        if not site_result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Site not found",
            )

    device = Device(
        host=device_data.host,
        api_port=device_data.api_port,
        api_ssl=device_data.api_ssl,
        api_user=api_user,
        api_password=encrypt_credential(api_password) if api_password else None,
        ssh_port=device_data.ssh_port if device_data.ssh_port else 22,
        ssh_user=ssh_user,
        ssh_password=encrypt_credential(ssh_password) if ssh_password else None,
        name=device_data.name,
        tags=device_data.tags,
        group=device_data.group,
        site_id=device_data.site_id,
        notes=device_data.notes,
        role=device_data.role,
        role_source="manual" if device_data.role else None,
        # SNMP fields
        snmp_enabled=device_data.snmp_enabled,
        snmp_use_custom=device_data.snmp_use_custom,
        snmp_version=device_data.snmp_version,
        snmp_port=device_data.snmp_port,
        snmp_community=encrypt_credential(device_data.snmp_community) if device_data.snmp_community else None,
    )

    db.add(device)
    await db.commit()
    await db.refresh(device)

    # Auto-fetch device info (version, board, identity) by connecting to the device
    fetch_result = await fetch_device_info(device)
    await db.commit()
    await db.refresh(device)

    await system_logger.info(
        category="device",
        message=f"Device added: {device.name or device.host}",
        details={
            "host": device.host,
            "name": device.name,
            "connection_mode": "direct",
            "auto_fetch": fetch_result["success"],
            "version": fetch_result.get("version"),
        },
        device_id=device.id,
        user_id=current_user.id if current_user else None,
    )

    return device_to_response(device)


# ============== Status Routes (must be before /{device_id} routes) ==============

class DeviceStatusResponse(BaseModel):
    id: int
    status: str
    last_seen: datetime | None = None


class BulkStatusResponse(BaseModel):
    statuses: list[DeviceStatusResponse]


class DashboardStats(BaseModel):
    total_devices: int
    online_count: int
    offline_count: int
    unknown_count: int
    inactive_count: int = 0  # NetBox status other than active; excluded from the three counts above
    online_percentage: float
    direct_mode_count: int
    agent_mode_count: int
    devices_needing_update: int
    latest_stable_version: str | None = None
    latest_lts_version: str | None = None
    # Active role filter (None = whole fleet) and fleet-wide composition by role.
    # role_counts is always unfiltered so the UI can render the filter chips.
    role: str | None = None
    role_counts: dict[str, int] = {}


class DeviceUpdateInfo(BaseModel):
    id: int
    name: str | None
    identity: str | None
    current_version: str | None
    latest_version: str | None
    role: str | None = None


class DashboardResponse(BaseModel):
    stats: DashboardStats
    outdated_devices: list[DeviceUpdateInfo]



@router.get("/dashboard", response_model=DashboardResponse)
async def get_dashboard_stats(
    db: DB,
    current_user: CurrentUser,
    role: str | None = None,
):
    """
    Get dashboard statistics including device counts, online/offline status,
    connection modes, and firmware update status.

    ``role`` narrows every figure to one normalized role (router, switch, ap,
    cpe, other, or ``unassigned``). ``role_counts`` is always fleet-wide.
    """
    from app.api.firmware import fetch_latest_versions, compare_versions, clean_version

    role = role.strip().lower() if role else None
    if role == "all":
        role = None
    if role is not None and len(role) > 100:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid role filter")

    def _role_clause():
        # Display role: exact NetBox role name, else the normalized class (see DISPLAY_ROLE)
        return None if role is None else display_role_filter(role)

    # Fleet composition by display role (unfiltered)
    role_rows = (await db.execute(
        select(DISPLAY_ROLE, func.count().label("cnt")).group_by(DISPLAY_ROLE)
    )).all()
    role_counts = merge_role_counts(role_rows)

    # Use SQL aggregation for status/mode counts instead of loading all objects
    in_service = IN_SERVICE.label("in_service")
    count_query = select(
        Device.status,
        Device.connection_mode,
        in_service,
        func.count().label("cnt"),
    ).group_by(Device.status, Device.connection_mode, in_service)
    if (clause := _role_clause()) is not None:
        count_query = count_query.where(clause)
    counts = summarize_status_counts((await db.execute(count_query)).all())

    total = counts["total"]
    online = counts["online"]
    offline = counts["offline"]
    unknown = counts["unknown"]
    inactive = counts["inactive"]
    agent_mode = counts["agent"]
    direct_mode = counts["direct"]

    # Share of the devices that are supposed to be up
    expected_up = total - inactive
    online_percentage = (online / expected_up * 100) if expected_up > 0 else 0.0

    # Fetch latest firmware versions
    firmware = await fetch_latest_versions()
    latest_stable = firmware.stable.version if firmware.stable else None
    latest_lts = firmware.long_term.version if firmware.long_term else None

    # Only load devices with versions for firmware comparison (lightweight query)
    version_query = select(
        Device.id, Device.name, Device.identity, Device.version, Device.role
    ).where(Device.version.isnot(None), Device.version != "")
    if (clause := _role_clause()) is not None:
        version_query = version_query.where(clause)
    version_result = await db.execute(version_query)
    version_rows = version_result.all()

    # Check which devices need updates
    outdated_devices = []
    for dev_id, dev_name, dev_identity, dev_version, dev_role in version_rows:
        current = clean_version(dev_version)
        major = current.split(".")[0] if current else "7"

        # v6 compares to LTS, v7+ compares to stable
        if major == "6" and latest_lts:
            if compare_versions(current, latest_lts):
                outdated_devices.append(DeviceUpdateInfo(
                    id=dev_id,
                    name=dev_name,
                    identity=dev_identity,
                    current_version=current,
                    latest_version=latest_lts,
                    role=dev_role,
                ))
        elif latest_stable:
            if compare_versions(current, latest_stable):
                outdated_devices.append(DeviceUpdateInfo(
                    id=dev_id,
                    name=dev_name,
                    identity=dev_identity,
                    current_version=current,
                    latest_version=latest_stable,
                    role=dev_role,
                ))

    stats = DashboardStats(
        total_devices=total,
        online_count=online,
        offline_count=offline,
        unknown_count=unknown,
        inactive_count=inactive,
        online_percentage=round(online_percentage, 1),
        direct_mode_count=direct_mode,
        agent_mode_count=agent_mode,
        devices_needing_update=len(outdated_devices),
        latest_stable_version=latest_stable,
        latest_lts_version=latest_lts,
        role=role,
        role_counts=role_counts,
    )

    return DashboardResponse(stats=stats, outdated_devices=outdated_devices)


@router.get("/status", response_model=BulkStatusResponse)
async def get_devices_status(db: DB, current_user: CurrentUser):
    """
    Get current status of all devices from database.
    This is a fast read-only endpoint - statuses are updated by the background health scheduler.
    Use this for frequent polling (e.g., every 5 seconds).
    """
    result = await db.execute(select(Device))
    devices = result.scalars().all()

    statuses = [
        DeviceStatusResponse(
            id=device.id,
            status=device.status,
            last_seen=device.last_seen,
        )
        for device in devices
    ]

    return BulkStatusResponse(statuses=statuses)


@router.post("/status/check", response_model=BulkStatusResponse)
async def check_devices_status(db: DB, current_user: CurrentUser):
    """
    Force a live status check for all devices.
    Uses a lightweight ping (system identity) to check connectivity.
    NOTE: This is slower as it makes live connections. For frequent polling, use GET /status instead.
    """
    result = await db.execute(select(Device))
    devices = result.scalars().all()

    statuses = []

    def _check_device_sync(dev_host, dev_api_user, dev_api_password, dev_api_port, dev_api_ssl, dev_api_ssl_verify):
        """Synchronous RouterOS identity check (runs in thread)."""
        password = decrypt_credential(dev_api_password) if dev_api_password else ""
        connection = routeros_api.RouterOsApiPool(
            host=dev_host, port=dev_api_port, username=dev_api_user,
            password=password, use_ssl=dev_api_ssl, ssl_verify=dev_api_ssl_verify,
            plaintext_login=True,
        )
        api = connection.get_api()
        identity_resource = api.get_resource("/system/identity")
        identity_resource.get()
        connection.disconnect()

    for device in devices:
        # Agent mode devices get status from MQTT heartbeats, not API checks
        if device.connection_mode == "agent":
            statuses.append(DeviceStatusResponse(
                id=device.id,
                status=device.status,
                last_seen=device.last_seen,
            ))
            continue

        try:
            await asyncio.to_thread(
                _check_device_sync,
                device.host, device.api_user, device.api_password,
                device.api_port, device.api_ssl, device.api_ssl_verify,
            )

            # Update device status
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)

            statuses.append(DeviceStatusResponse(
                id=device.id,
                status="online",
                last_seen=device.last_seen,
            ))

        except routeros_api.exceptions.RouterOsApiConnectionError:
            device.status = "offline"
            statuses.append(DeviceStatusResponse(
                id=device.id,
                status="offline",
                last_seen=device.last_seen,
            ))
        except (ConnectionError, TimeoutError, OSError) as e:
            logger.debug(f"Device {device.id} connection failed: {type(e).__name__}")
            device.status = "offline"
            statuses.append(DeviceStatusResponse(
                id=device.id,
                status="offline",
                last_seen=device.last_seen,
            ))
        except Exception as e:
            logger.warning(f"Unexpected error checking device {device.id}: {type(e).__name__}: {e}")
            device.status = "offline"
            statuses.append(DeviceStatusResponse(
                id=device.id,
                status="offline",
                last_seen=device.last_seen,
            ))

    await db.commit()

    return BulkStatusResponse(statuses=statuses)


# ============== Device-specific Routes ==============

@router.get("/{device_id}", response_model=DeviceResponse)
async def get_device(device_id: int, db: DB, current_user: CurrentUser):
    """Get a specific device by ID."""
    result = await db.execute(
        select(Device).options(selectinload(Device.site)).where(Device.id == device_id)
    )
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    return device_to_response(device)


@router.put("/{device_id}", response_model=DeviceResponse)
async def update_device(
    device_id: int,
    device_data: DeviceUpdate,
    db: DB,
    current_user: Annotated[User | None, Depends(require_write_permission("device:edit"))],
):
    """Update a device. Requires device:edit permission."""
    result = await db.execute(
        select(Device).options(selectinload(Device.site)).where(Device.id == device_id)
    )
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    update_data = device_data.model_dump(exclude_unset=True)

    # Validate site_id if provided
    if "site_id" in update_data and update_data["site_id"] is not None:
        site_result = await db.execute(select(Site).where(Site.id == update_data["site_id"]))
        if not site_result.scalar_one_or_none():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Site not found",
            )

    # Credential sets store already-encrypted passwords; they are applied after the
    # encryption step below so they are not encrypted a second time.
    preset_api_password: str | None = None
    preset_ssh_password: str | None = None

    # Handle API credential set
    if "api_credential_id" in update_data:
        cred_id = update_data.pop("api_credential_id")
        if cred_id:
            cred_result = await db.execute(
                select(CredentialSet).where(
                    CredentialSet.id == cred_id,
                    CredentialSet.credential_type == "api"
                )
            )
            cred = cred_result.scalar_one_or_none()
            if not cred:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="API credential set not found",
                )
            update_data["api_user"] = cred.username
            preset_api_password = cred.encrypted_password
            update_data.pop("api_password", None)

    # Handle SSH credential set
    if "ssh_credential_id" in update_data:
        cred_id = update_data.pop("ssh_credential_id")
        if cred_id:
            cred_result = await db.execute(
                select(CredentialSet).where(
                    CredentialSet.id == cred_id,
                    CredentialSet.credential_type == "ssh"
                )
            )
            cred = cred_result.scalar_one_or_none()
            if not cred:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="SSH credential set not found",
                )
            update_data["ssh_user"] = cred.username
            preset_ssh_password = cred.encrypted_password
            update_data.pop("ssh_password", None)

    # Encrypt credentials if provided, or set to None if empty string (to clear)
    if "api_password" in update_data:
        if update_data["api_password"]:
            update_data["api_password"] = encrypt_credential(update_data["api_password"])
        else:
            update_data["api_password"] = None

    # Encrypt SSH password if provided, or set to None if empty string (to disable terminal)
    if "ssh_password" in update_data:
        if update_data["ssh_password"]:
            update_data["ssh_password"] = encrypt_credential(update_data["ssh_password"])
        else:
            update_data["ssh_password"] = None

    # Encrypt SNMP community if provided, or set to None if empty string
    if "snmp_community" in update_data:
        if update_data["snmp_community"]:
            update_data["snmp_community"] = encrypt_credential(update_data["snmp_community"])
        else:
            update_data["snmp_community"] = None

    if preset_api_password is not None:
        update_data["api_password"] = preset_api_password
    if preset_ssh_password is not None:
        update_data["ssh_password"] = preset_ssh_password

    # A role chosen by an operator is authoritative; clearing it re-enables inference.
    if "role" in update_data:
        if update_data["role"]:
            update_data["role_source"] = "manual"
        else:
            update_data["role"] = None
            update_data["role_source"] = None

    for field, value in update_data.items():
        setattr(device, field, value)

    if "role" in update_data and update_data["role"] is None:
        apply_inferred_role(device)

    await db.commit()

    # Re-load with site relationship in a single query
    result = await db.execute(
        select(Device).options(selectinload(Device.site)).where(Device.id == device_id)
    )
    device = result.scalar_one_or_none()

    await system_logger.info(
        category="device",
        message=f"Device updated: {device.name or device.host}",
        details={"host": device.host, "name": device.name, "fields_changed": list(update_data.keys())},
        device_id=device.id,
        user_id=current_user.id if current_user else None,
    )

    return device_to_response(device)


@router.delete("/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit(RATE_LIMITS["delete"])
async def delete_device(
    request: Request,
    device_id: int,
    db: DB,
    current_user: Annotated[User | None, Depends(require_write_permission("device:delete"))],
):
    """Delete a device. Requires device:delete permission."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    device_name = device.name or device.host
    device_host = device.host

    await db.delete(device)
    await db.commit()

    await system_logger.info(
        category="device",
        message=f"Device deleted: {device_name}",
        details={"host": device_host, "name": device_name},
        user_id=current_user.id if current_user else None,
    )


@router.post("/{device_id}/test", response_model=DeviceTestResult)
@limiter.limit(RATE_LIMITS["device_test"])
async def test_device_connection(request: Request, device_id: int, db: DB, current_user: CurrentUser):
    """Test API connection to a device and fetch its identity."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Handle agent mode devices
    if device.connection_mode == "agent":
        from app.core.agent_manager import agent_manager

        if not agent_manager.is_connected(device.serial):
            return DeviceTestResult(
                success=False,
                message="Agent not connected",
            )

        # Fetch system identity and resource via agent
        identity_result = await execute_agent_fetch(device, "/system/identity", db)
        resource_result = await execute_agent_fetch(device, "/system/resource", db)

        identity = None
        version = None
        board = None

        if identity_result.success and identity_result.data:
            identity = identity_result.data[0].get("name")

        if resource_result.success and resource_result.data:
            res = resource_result.data[0]
            version = res.get("version", "").split()[0] if res.get("version") else None
            board = res.get("board_name")

        # Update device info
        if identity:
            device.identity = identity
        if version:
            device.version = version
        if board:
            device.board = board
            apply_inferred_role(device)
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        await db.commit()

        return DeviceTestResult(
            success=True,
            message="Agent connection successful",
            identity=identity,
            version=version,
            board=board,
        )

    # Direct API connection for non-agent devices
    try:
        connection = get_api_connection(device)
        api = connection.get_api()

        # Get system identity
        identity_resource = api.get_resource("/system/identity")
        identity_result = identity_resource.get()
        identity = identity_result[0].get("name") if identity_result else None

        # Get system resource info
        resource = api.get_resource("/system/resource")
        resource_result = resource.get()

        version = None
        board = None
        if resource_result:
            res = resource_result[0]
            version = res.get("version", "").split()[0] if res.get("version") else None
            board = res.get("board-name")

        connection.disconnect()

        # Update device with discovered info
        device.identity = identity
        device.version = version
        device.board = board
        apply_inferred_role(device)
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)

        await db.commit()
        await db.refresh(device)

        await system_logger.info(
            category="connection",
            message="Connection test successful",
            details={"host": device.host, "identity": identity, "version": version},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )

        return DeviceTestResult(
            success=True,
            message="Connection successful",
            identity=identity,
            version=version,
            board=board,
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        device.status = "offline"
        await db.commit()
        error_msg = sanitize_error_message(str(e))
        await system_logger.error(
            category="connection",
            message=f"API connection failed: {error_msg}",
            details={"host": device.host, "error": error_msg},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )

        return DeviceTestResult(
            success=False,
            message=f"API connection failed: {error_msg}",
        )
    except (ConnectionError, TimeoutError, OSError) as e:
        device.status = "offline"
        await db.commit()
        logger.debug(f"Device {device_id} test connection failed: {type(e).__name__}: {e}")
        await system_logger.error(
            category="connection",
            message=f"Connection failed: {type(e).__name__}",
            details={"host": device.host, "error_type": type(e).__name__},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )

        return DeviceTestResult(
            success=False,
            message=f"Connection failed: {type(e).__name__}",
        )
    except Exception as e:
        device.status = "unknown"
        await db.commit()
        logger.warning(f"Unexpected error testing device {device_id}: {type(e).__name__}: {e}")
        await system_logger.error(
            category="connection",
            message=f"Unexpected error testing connection: {type(e).__name__}",
            details={"host": device.host, "error": str(e)},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
            exc_info=True,
        )

        return DeviceTestResult(
            success=False,
            message=f"Connection error: {sanitize_error_message(str(e))}",
        )


@router.post("/{device_id}/command", response_model=RouterOSResponse)
@limiter.limit(RATE_LIMITS["device_command"])
async def execute_command(
    request: Request,
    device_id: int,
    cmd: RouterOSCommand,
    db: DB,
    current_user: CurrentUser,
):
    """Execute a RouterOS API command on a device and return results."""
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Parse the command to extract the resource path and operation
    command = cmd.command.strip()

    # Extract the base command path (before any space-separated arguments)
    base_command = command.split()[0] if " " in command else command

    # Determine the operation type and resource path
    is_print = base_command.endswith("/print")
    resource_path = base_command

    # Remove operation suffix to get the base resource path
    for suffix in ["/print", "/set", "/add", "/remove", "/enable", "/disable", "/start", "/stop"]:
        if resource_path.endswith(suffix):
            resource_path = resource_path[:-len(suffix)]
            break

    # Allow all /print operations (read-only) without restriction
    # Only restrict write operations if needed in the future
    if not is_print:
        # For non-print operations, only allow specific safe commands
        safe_commands = ["/ping", "/tool/traceroute"]
        if resource_path not in safe_commands and not base_command.startswith("/tool/"):
            return RouterOSResponse(
                success=False,
                error=f"Only print (read) operations are allowed. Use '{resource_path}/print' instead.",
            )

    # Handle agent mode devices differently
    if device.connection_mode == "agent":
        return await execute_agent_fetch(device, resource_path, db)

    pool_key = device_pool_key(device)

    def _execute_command_sync():
        # Read-only (print) path: reuse a pooled session instead of logging in per request
        data = routeros_pool.run_read(
            pool_key, lambda: get_api_connection(device),
            lambda api: api.get_resource(resource_path).get(),
        )
        # Normalize keys in thread to avoid blocking event loop
        result_data = []
        for item in data:
            normalized = {k.replace("-", "_"): v for k, v in item.items()}
            result_data.append(normalized)
        return result_data

    try:
        result_data = await asyncio.to_thread(_execute_command_sync)

        # Update last seen
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        await db.commit()

        return RouterOSResponse(success=True, data=result_data)

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        error_msg = sanitize_error_message(str(e))
        await system_logger.error(
            category="command",
            message=f"Command failed - API connection error",
            details={"command": cmd.command, "error": error_msg},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return RouterOSResponse(success=False, error=f"API connection error: {error_msg}")
    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        error_msg = sanitize_error_message(str(e))
        await system_logger.error(
            category="command",
            message=f"Command failed - API communication error",
            details={"command": cmd.command, "error": error_msg},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return RouterOSResponse(success=False, error=f"API communication error: {error_msg}")
    except (ConnectionError, TimeoutError, OSError) as e:
        logger.debug(f"Device {device_id} command failed: {type(e).__name__}: {e}")
        await system_logger.error(
            category="command",
            message=f"Command failed - connection error: {type(e).__name__}",
            details={"command": cmd.command, "error_type": type(e).__name__},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return RouterOSResponse(success=False, error=f"Connection error: {type(e).__name__}")
    except Exception as e:
        logger.warning(f"Unexpected error executing command on device {device_id}: {type(e).__name__}: {e}")
        await system_logger.error(
            category="command",
            message=f"Command failed - unexpected error: {type(e).__name__}",
            details={"command": cmd.command, "error": str(e)},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
            exc_info=True,
        )
        return RouterOSResponse(success=False, error=f"Error: {sanitize_error_message(str(e))}")


class ResourceAction(BaseModel):
    """Request body for resource CRUD operations."""
    resource: str  # e.g., "/interface/vlan"
    action: str  # "add", "set", "remove", "enable", "disable"
    id: str | None = None  # Required for set/remove/enable/disable (the .id field)
    data: dict | None = None  # Data for add/set operations


class ResourceActionResponse(BaseModel):
    success: bool
    message: str | None = None
    data: dict | None = None  # For add, returns the created item
    error: str | None = None


# Resources that support write operations (CRUD)
WRITABLE_RESOURCES = [
    "/interface",
    "/interface/vlan",
    "/interface/bridge",
    "/interface/bridge/port",
    "/interface/bridge/vlan",
    "/interface/bonding",
    "/interface/list",
    "/interface/list/member",
    "/ip/address",
    "/ip/route",
    "/ip/pool",
    "/ip/firewall/filter",
    "/ip/firewall/nat",
    "/ip/firewall/mangle",
    "/ip/firewall/raw",
    "/ip/firewall/address-list",
    "/ip/dns/static",
    "/ip/dhcp-server",
    "/ip/dhcp-server/network",
    "/ip/dhcp-server/lease",
    "/queue/simple",
    "/queue/tree",
    "/system/scheduler",
    "/system/script",
    "/ppp/secret",
    "/ppp/profile",
    "/ip/traffic-flow/target",
    "/tool/netwatch",
]


@router.post("/{device_id}/resource", response_model=ResourceActionResponse)
@limiter.limit(RATE_LIMITS["device_command"])
async def execute_resource_action(
    request: Request,
    device_id: int,
    action_request: ResourceAction,
    db: DB,
    current_user: CurrentUser,
):
    """
    Execute a CRUD action on a RouterOS resource.

    Actions:
    - add: Create a new item (requires data)
    - set: Update an existing item (requires id and data)
    - remove: Delete an item (requires id)
    - enable: Enable an item (requires id)
    - disable: Disable an item (requires id)
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Validate resource is writable
    resource_path = action_request.resource.strip()
    if resource_path not in WRITABLE_RESOURCES:
        return ResourceActionResponse(
            success=False,
            error=f"Resource not writable: {resource_path}",
        )

    # Validate action
    valid_actions = ["add", "set", "remove", "enable", "disable"]
    if action_request.action not in valid_actions:
        return ResourceActionResponse(
            success=False,
            error=f"Invalid action: {action_request.action}. Must be one of: {', '.join(valid_actions)}",
        )

    # Validate required fields based on action
    if action_request.action == "add":
        if not action_request.data:
            return ResourceActionResponse(
                success=False,
                error="Data is required for add action",
            )
    elif action_request.action in ["set", "remove", "enable", "disable"]:
        if not action_request.id:
            return ResourceActionResponse(
                success=False,
                error=f"ID is required for {action_request.action} action",
            )

    # Permission: viewers cannot write, and a permission set limits writes to its actions
    allowed, required_action = user_may_write_resource(current_user, resource_path)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: {required_action or 'write access'} required",
        )

    # Staging: when it is on for the device, changes must go through review
    if device.staging_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Staging is enabled for this device: stage the change for approval instead of writing directly",
        )

    # Agent mode not supported for write operations yet
    if device.connection_mode == "agent":
        return ResourceActionResponse(
            success=False,
            error="Write operations not yet supported for agent mode devices",
        )

    try:
        logger.info(f"Resource action on device {device_id}: {action_request.action} {resource_path}")
        logger.info(f"Target device: {device.name} (host={device.host}, serial={device.serial})")
        if action_request.data:
            logger.info(f"Request data: {action_request.data}")
        if action_request.id:
            logger.info(f"Target ID: {action_request.id}")

        connection = get_api_connection(device)
        api = connection.get_api()

        # SAFETY GUARD: Verify we're connected to the correct device
        # Check 1: Verify serial number matches (for hardware devices)
        # Check 2: Verify identity matches (fallback for CHR/x86)
        verified = False
        connected_identity = None

        # Imported devices (NetBox / Kea) carry a synthetic serial until the first successful
        # connection replaces it. Never compare against a synthetic value: learn the real serial
        # here and fall through to the identity check instead of aborting on a guaranteed mismatch.
        synthetic_serial = bool(device.serial) and device.serial.startswith(("netbox_", "kea_"))
        if synthetic_serial:
            try:
                rb_info = api.get_resource("/system/routerboard").get()
                connected_serial = rb_info[0].get("serial-number", "") if rb_info else ""
                if connected_serial:
                    logger.info(f"Learned hardware serial {connected_serial} for imported device {device_id} (was {device.serial})")
                    device.serial = connected_serial
            except Exception as e:
                logger.debug(f"Routerboard check failed for imported device (may be CHR/x86): {e}")
        elif device.serial:
            try:
                routerboard = api.get_resource("/system/routerboard")
                rb_info = routerboard.get()
                if rb_info:
                    connected_serial = rb_info[0].get("serial-number", "")
                    if connected_serial and connected_serial != device.serial:
                        connection.disconnect()
                        logger.error(
                            f"SAFETY ABORT: Serial mismatch! Expected {device.serial}, "
                            f"got {connected_serial}. Aborting operation on device {device_id}."
                        )
                        return ResourceActionResponse(
                            success=False,
                            error=f"Device serial mismatch - expected {device.serial}, connected to {connected_serial}. Operation aborted for safety.",
                        )
                    logger.info(f"Device identity verified via serial: {connected_serial}")
                    verified = True
            except Exception as e:
                # Routerboard not available (CHR/x86), try identity check
                logger.debug(f"Routerboard check failed (may be CHR/x86): {e}")

        # Fallback: verify via system identity if serial check didn't work
        if not verified and device.identity:
            try:
                identity_resource = api.get_resource("/system/identity")
                identity_info = identity_resource.get()
                if identity_info:
                    connected_identity = identity_info[0].get("name", "")
                    if connected_identity and connected_identity != device.identity:
                        connection.disconnect()
                        logger.error(
                            f"SAFETY ABORT: Identity mismatch! Expected {device.identity}, "
                            f"got {connected_identity}. Aborting operation on device {device_id}."
                        )
                        return ResourceActionResponse(
                            success=False,
                            error=f"Device identity mismatch - expected {device.identity}, connected to {connected_identity}. Operation aborted for safety.",
                        )
                    logger.info(f"Device identity verified via name: {connected_identity}")
                    verified = True
            except Exception as e:
                logger.warning(f"Could not verify device identity: {e}")

        if not verified:
            logger.warning(f"Could not verify device identity for device {device_id} - proceeding with caution")

        resource = api.get_resource(resource_path)

        result_data = None
        message = None

        if action_request.action == "add":
            # Convert data keys from snake_case to kebab-case for RouterOS
            # Skip None and empty string values - RouterOS doesn't accept empty values for most fields
            ros_data = {}
            for key, value in action_request.data.items():
                if value is None or value == "":
                    continue
                ros_key = key.replace("_", "-")
                ros_data[ros_key] = str(value)

            logger.info(f"RouterOS add command: {resource_path} with data: {ros_data}")
            # Add the resource
            created = resource.add(**ros_data)
            message = "Resource created successfully"
            # Try to get the created item's ID if returned
            if created:
                result_data = {"id": created}

        elif action_request.action == "set":
            # Convert data keys from snake_case to kebab-case
            # Skip None and empty string values - RouterOS doesn't accept empty values for most fields
            ros_data = {}
            for key, value in action_request.data.items():
                if value is None or value == "":
                    continue
                ros_key = key.replace("_", "-")
                ros_data[ros_key] = str(value)

            logger.info(f"RouterOS set command: {resource_path} id={action_request.id} with data: {ros_data}")
            resource.set(id=action_request.id, **ros_data)
            message = "Resource updated successfully"

        elif action_request.action == "remove":
            logger.info(f"RouterOS remove command: {resource_path} id={action_request.id}")
            resource.remove(id=action_request.id)
            message = "Resource removed successfully"

        elif action_request.action == "enable":
            logger.info(f"RouterOS enable command: {resource_path} id={action_request.id}")
            resource.set(id=action_request.id, disabled="false")
            message = "Resource enabled successfully"

        elif action_request.action == "disable":
            logger.info(f"RouterOS disable command: {resource_path} id={action_request.id}")
            resource.set(id=action_request.id, disabled="true")
            message = "Resource disabled successfully"

        connection.disconnect()

        # Update last seen
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        await db.commit()

        logger.info(f"Resource action completed successfully: {message}")

        await system_logger.info(
            category="command",
            message=f"Resource {action_request.action}: {action_request.resource}",
            details={
                "resource": action_request.resource,
                "action": action_request.action,
                "id": action_request.id,
                "data": action_request.data,
            },
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )

        return ResourceActionResponse(success=True, message=message, data=result_data)

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        await system_logger.error(
            category="command",
            message=f"Resource action failed - API connection error",
            details={"resource": action_request.resource, "action": action_request.action, "error": sanitize_error_message(str(e))},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return ResourceActionResponse(success=False, error=f"API connection error: {sanitize_error_message(str(e))}")
    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        await system_logger.error(
            category="command",
            message=f"Resource action failed - API error",
            details={"resource": action_request.resource, "action": action_request.action, "error": sanitize_error_message(str(e))},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return ResourceActionResponse(success=False, error=f"API error: {sanitize_error_message(str(e))}")
    except (ConnectionError, TimeoutError, OSError) as e:
        logger.debug(f"Device {device_id} resource action failed: {type(e).__name__}: {e}")
        await system_logger.error(
            category="command",
            message=f"Resource action failed - connection error",
            details={"resource": action_request.resource, "action": action_request.action, "error_type": type(e).__name__},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
        )
        return ResourceActionResponse(success=False, error=f"Connection error: {type(e).__name__}")
    except Exception as e:
        logger.warning(f"Unexpected error executing resource action on device {device_id}: {type(e).__name__}: {e}")
        await system_logger.error(
            category="command",
            message=f"Resource action failed - unexpected error",
            details={"resource": action_request.resource, "action": action_request.action, "error": str(e)},
            device_id=device.id,
            user_id=current_user.id if current_user else None,
            exc_info=True,
        )
        return ResourceActionResponse(success=False, error=f"Error: {sanitize_error_message(str(e))}")


class TerminalCommand(BaseModel):
    command: str


class TerminalResponse(BaseModel):
    success: bool
    output: str | None = None
    data: list[dict] | None = None
    error: str | None = None


class InterfaceTrafficData(BaseModel):
    name: str
    rx_bytes: int
    tx_bytes: int
    rx_packets: int
    tx_packets: int
    timestamp: datetime


class InterfaceTrafficResponse(BaseModel):
    success: bool
    data: InterfaceTrafficData | None = None
    error: str | None = None


@router.get("/{device_id}/interface/{interface_name}/traffic", response_model=InterfaceTrafficResponse)
async def get_interface_traffic(
    device_id: int,
    interface_name: str,
    db: DB,
    current_user: CurrentUser,
):
    """
    Get traffic statistics (byte counters) for a specific interface.
    Returns cumulative byte/packet counters - the frontend calculates rates.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Handle agent mode devices
    if device.connection_mode == "agent":
        # Fetch interface data via agent
        fetch_result = await execute_agent_fetch(device, "/interface", db)
        if not fetch_result.success:
            return InterfaceTrafficResponse(
                success=False,
                error=fetch_result.error or "Failed to fetch interface data",
            )

        # Find the specific interface
        target_interface = None
        for iface in (fetch_result.data or []):
            if iface.get("name") == interface_name:
                target_interface = iface
                break

        if target_interface is None:
            return InterfaceTrafficResponse(
                success=False,
                error=f"Interface '{interface_name}' not found",
            )

        # Parse the byte counters (keys are already normalized with underscores)
        rx_bytes = int(target_interface.get("rx_byte", "0"))
        tx_bytes = int(target_interface.get("tx_byte", "0"))
        rx_packets = int(target_interface.get("rx_packet", "0"))
        tx_packets = int(target_interface.get("tx_packet", "0"))

        return InterfaceTrafficResponse(
            success=True,
            data=InterfaceTrafficData(
                name=interface_name,
                rx_bytes=rx_bytes,
                tx_bytes=tx_bytes,
                rx_packets=rx_packets,
                tx_packets=tx_packets,
                timestamp=datetime.now(timezone.utc),
            ),
        )

    # Direct API connection for non-agent devices
    try:
        # Interface statistics (rx-byte, tx-byte, ...). Polled every few seconds by the
        # traffic charts, so it runs off the event loop on a pooled session.
        pool_key = device_pool_key(device)
        interfaces = await asyncio.to_thread(
            routeros_pool.run_read, pool_key, lambda: get_api_connection(device),
            lambda api: api.get_resource("/interface").get(),
        )

        # Find the specific interface
        target_interface = None
        for iface in interfaces:
            if iface.get("name") == interface_name:
                target_interface = iface
                break

        if target_interface is None:
            return InterfaceTrafficResponse(
                success=False,
                error=f"Interface '{interface_name}' not found",
            )

        # Parse the byte counters
        rx_bytes = int(target_interface.get("rx-byte", "0"))
        tx_bytes = int(target_interface.get("tx-byte", "0"))
        rx_packets = int(target_interface.get("rx-packet", "0"))
        tx_packets = int(target_interface.get("tx-packet", "0"))

        return InterfaceTrafficResponse(
            success=True,
            data=InterfaceTrafficData(
                name=interface_name,
                rx_bytes=rx_bytes,
                tx_bytes=tx_bytes,
                rx_packets=rx_packets,
                tx_packets=tx_packets,
                timestamp=datetime.now(timezone.utc),
            ),
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        return InterfaceTrafficResponse(
            success=False,
            error=f"API connection error: {sanitize_error_message(str(e))}",
        )
    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        return InterfaceTrafficResponse(
            success=False,
            error=f"API communication error: {sanitize_error_message(str(e))}",
        )
    except (ConnectionError, TimeoutError, OSError) as e:
        logger.debug(f"Device {device_id} interface traffic failed: {type(e).__name__}: {e}")
        return InterfaceTrafficResponse(
            success=False,
            error=f"Connection error: {type(e).__name__}",
        )
    except Exception as e:
        logger.warning(f"Unexpected error getting interface traffic for device {device_id}: {type(e).__name__}: {e}")
        return InterfaceTrafficResponse(
            success=False,
            error=f"Error: {sanitize_error_message(str(e))}",
        )


async def poll_agent_command(
    device_command: DeviceCommand,
    device: Device,
    db,
    timeout: float = 30.0,
    poll_interval: float = 0.5
) -> tuple[bool, str | None, str | None]:
    """
    Poll database for agent command completion.

    Args:
        device_command: The command record to poll
        device: The device (for updating last_seen)
        db: Database session
        timeout: Maximum time to wait in seconds
        poll_interval: Time between polls in seconds

    Returns:
        Tuple of (success, output, error)
        - On success: (True, output_string, None)
        - On failure: (False, None, error_string)
    """
    elapsed = 0.0

    while elapsed < timeout:
        await asyncio.sleep(poll_interval)
        elapsed += poll_interval

        # Refresh command from database
        await db.refresh(device_command)

        if device_command.status == CommandStatus.COMPLETED.value:
            # Update device last seen
            device.status = "online"
            device.last_seen = datetime.now(timezone.utc)
            await db.commit()
            return True, device_command.output, None

        elif device_command.status == CommandStatus.FAILED.value:
            return False, None, device_command.error or "Command failed"

        elif device_command.status == CommandStatus.TIMEOUT.value:
            return False, None, "Command timed out waiting for agent response"

    # Timeout reached - mark command as timed out
    device_command.status = CommandStatus.TIMEOUT.value
    await db.commit()
    return False, None, "Command timed out. Device may be offline or not polling."


def normalize_agent_data(data) -> list[dict]:
    """Normalize agent response data by converting hyphenated keys to underscores."""
    if isinstance(data, str):
        try:
            data = json.loads(data)
        except json.JSONDecodeError:
            return [{"output": data}]

    if not isinstance(data, list):
        return [data] if data else []

    normalized = []
    for item in data:
        if isinstance(item, dict):
            normalized.append({k.replace("-", "_"): v for k, v in item.items()})
        else:
            normalized.append(item)
    return normalized


async def execute_agent_command(device: Device, command: str, db) -> TerminalResponse:
    """
    Execute a command on an agent-mode device using HTTP polling queue.

    Flow:
    1. Queue command in database with PENDING status
    2. Agent polls GET /api/v1/agent/poll/{serial} to receive command
    3. Agent executes command and responds via HTTP or MQTT
    4. We poll the database until command completes or times out
    """
    if not device.serial:
        return TerminalResponse(
            success=False,
            error="Device has no serial number configured.",
        )

    if not transports.mqtt_agent_enabled:
        return TerminalResponse(success=False, error=f"{MQTT_DISABLED_REASON} (Settings → Agent Settings)")

    try:
        # Create command record in database
        device_command = DeviceCommand(
            command_id=str(uuid.uuid4()),
            device_id=device.id,
            serial=device.serial,
            command_type="cli",
            command=command,
            status=CommandStatus.PENDING.value,
            timeout_seconds=30,
        )
        db.add(device_command)
        await db.commit()

        # Poll for completion using shared helper
        success, output, error = await poll_agent_command(device_command, device, db)

        if success:
            return TerminalResponse(
                success=True,
                output=output or "Command executed successfully",
            )
        else:
            return TerminalResponse(success=False, error=error)

    except asyncio.CancelledError:
        raise
    except (ConnectionError, TimeoutError) as e:
        logger.debug(f"Agent command error for device {device.id}: {type(e).__name__}")
        return TerminalResponse(success=False, error=f"Agent connection error: {type(e).__name__}")
    except Exception as e:
        logger.warning(f"Agent command error for device {device.id}: {type(e).__name__}: {e}")
        return TerminalResponse(success=False, error=f"Failed to execute: {sanitize_error_message(str(e))}")


async def execute_agent_fetch(device: Device, resource_path: str, db) -> RouterOSResponse:
    """
    Fetch structured data from an agent-mode device.

    For WebSocket-connected agents, sends command directly via WebSocket.
    For MQTT agents, queues command for HTTP polling.
    """
    from app.core.agent_manager import agent_manager

    if not device.serial:
        return RouterOSResponse(success=False, error="Device has no serial number configured.")

    # Check if agent is connected via WebSocket
    if agent_manager.is_connected(device.serial):
        result = await agent_manager.send_command(
            serial=device.serial,
            command_id=str(uuid.uuid4()),
            command_type="fetch",
            command=resource_path,
            timeout=30
        )

        if result is None:
            return RouterOSResponse(success=False, error="Agent disconnected")

        if not result.get("success", False):
            return RouterOSResponse(success=False, error=result.get("error", "Fetch failed"))

        # Update device last seen
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        await db.commit()

        # Normalize and return data
        data = result.get("data") or result.get("output") or []
        return RouterOSResponse(success=True, data=normalize_agent_data(data))

    # Fall back to database polling for MQTT agents
    if not transports.mqtt_agent_enabled:
        reason = MQTT_DISABLED_REASON if transports.container_agent_enabled else "Agent connections are disabled"
        return RouterOSResponse(success=False, error=f"Agent not connected. {reason} (Settings → Agent Settings)")
    try:
        device_command = DeviceCommand(
            command_id=str(uuid.uuid4()),
            device_id=device.id,
            serial=device.serial,
            command_type="fetch",
            command=resource_path,
            status=CommandStatus.PENDING.value,
            timeout_seconds=30,
        )
        db.add(device_command)
        await db.commit()

        # Poll for completion using shared helper
        success, output, error = await poll_agent_command(device_command, device, db)

        if success:
            return RouterOSResponse(success=True, data=normalize_agent_data(output or "[]"))
        else:
            return RouterOSResponse(success=False, error=error)

    except asyncio.CancelledError:
        raise
    except (ConnectionError, TimeoutError) as e:
        logger.debug(f"Agent fetch error for device {device.id}: {type(e).__name__}")
        return RouterOSResponse(success=False, error=f"Agent connection error: {type(e).__name__}")
    except Exception as e:
        logger.warning(f"Agent fetch error for device {device.id}: {type(e).__name__}: {e}")
        return RouterOSResponse(success=False, error=f"Failed to fetch: {sanitize_error_message(str(e))}")


def parse_cli_to_api(command: str) -> tuple[str, dict]:
    """
    Convert RouterOS CLI command to API command path and attributes.

    CLI: /ip address add address=192.168.1.1/24 interface=ether1
    API: path=/ip/address/add, attrs={address: "192.168.1.1/24", interface: "ether1"}

    CLI: /interface print
    API: path=/interface/print, attrs={}

    CLI: /export compact
    API: path=/export, attrs={compact: ""}

    CLI: /tool/sniffer/quick interface="vlan20 - CX"
    API: path=/tool/sniffer/quick, attrs={interface: "vlan20 - CX"}
    """
    import shlex
    try:
        # Use shlex to properly handle quoted strings
        parts = shlex.split(command.strip())
    except ValueError:
        # Fallback to simple split if shlex fails
        parts = command.strip().split()

    if not parts:
        return "", {}

    path_parts = []
    attrs = {}

    # Actions that terminate the path
    actions = {"print", "add", "set", "remove", "enable", "disable",
               "getall", "get", "listen", "move", "comment", "reset",
               "export", "import", "edit", "find"}

    found_action = False

    for part in parts:
        if "=" in part:
            # It's an attribute (key=value)
            key, value = part.split("=", 1)
            attrs[key] = value
        elif part.startswith("/"):
            # Start of path - split by / and add all parts
            subparts = part.strip("/").split("/")
            path_parts.extend(subparts)
        elif part in actions:
            # It's an action - add to path and mark that we found it
            path_parts.append(part)
            found_action = True
        elif not found_action:
            # Before action: treat as path component (e.g., "address" in "/ip address print")
            path_parts.append(part)
        else:
            # After action: treat as a flag (empty value attribute)
            attrs[part] = ""

    api_path = "/" + "/".join(path_parts) if path_parts else "/"
    return api_path, attrs


@router.post("/{device_id}/terminal", response_model=TerminalResponse)
async def terminal_execute(
    device_id: int,
    cmd: TerminalCommand,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Execute any RouterOS command via API - full terminal access.
    Uses low-level API communication for maximum compatibility.
    For agent-mode devices, uses MQTT to send commands.
    Requires admin or superuser role (viewers are not allowed).
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    command = cmd.command.strip()
    if not command:
        return TerminalResponse(success=False, error="Empty command")

    # Check if device is in agent mode - use MQTT
    if device.connection_mode == "agent":
        return await execute_agent_command(device, command, db)

    try:
        # Get connection
        password = decrypt_credential(device.api_password) if device.api_password else ""

        connection = routeros_api.RouterOsApiPool(
            host=device.host,
            port=device.api_port,
            username=device.api_user,
            password=password,
            use_ssl=device.api_ssl,
            ssl_verify=device.api_ssl_verify,
            plaintext_login=True,
        )

        api = connection.get_api()

        # Parse CLI command to API format
        api_path, attrs = parse_cli_to_api(command)

        if not api_path or api_path == "/":
            connection.disconnect()
            return TerminalResponse(success=False, error=f"Could not parse command: {command}")

        # Build the API call attributes
        call_attrs = {}
        for key, value in attrs.items():
            if value:
                call_attrs[key] = value
            else:
                call_attrs[key] = ""

        # Determine if this is a callable command vs a resource query
        # Commands like /ping, /tool/traceroute need: api.get_resource('/').call('ping', {...})
        # or api.get_resource('/tool').call('traceroute', {...})

        # Parse the path to get base path and command name
        path_parts = api_path.strip('/').split('/')

        # Check if last part is an action/command
        actions = {"print", "add", "set", "remove", "enable", "disable", "start", "stop",
                   "ping", "traceroute", "fetch", "getall", "get", "quick", "clear", "flush",
                   "scan", "check-for-updates", "install", "uninstall", "downgrade"}

        try:
            if path_parts and path_parts[-1] in actions:
                # Last part is the command, rest is the path
                cmd_name = path_parts[-1]
                base_path = '/' + '/'.join(path_parts[:-1]) if len(path_parts) > 1 else '/'
                resource = api.get_resource(base_path)
                response = resource.call(cmd_name, call_attrs)
            elif api_path in ['/ping']:
                # Special case: /ping is a root-level command
                resource = api.get_resource('/')
                response = resource.call('ping', call_attrs)
            else:
                # Standard resource query - use get() which does /print internally
                # Remove any trailing action from path
                resource_path = api_path
                for suffix in ["/print", "/getall", "/get"]:
                    if resource_path.endswith(suffix):
                        resource_path = resource_path[:-len(suffix)]
                        break

                resource = api.get_resource(resource_path)
                response = resource.get()

        except routeros_api.exceptions.RouterOsApiCommunicationError as e:
            connection.disconnect()
            return TerminalResponse(success=False, error=sanitize_error_message(str(e)))
        except Exception as e:
            connection.disconnect()
            logger.debug(f"Terminal command failed: {type(e).__name__}: {e}")
            return TerminalResponse(success=False, error=sanitize_error_message(str(e)))

        connection.disconnect()

        # Format output
        output_lines = []
        result_data = []

        if isinstance(response, list):
            for idx, item in enumerate(response):
                if isinstance(item, dict):
                    # Normalize keys and build output
                    normalized = {}
                    output_lines.append(f"{idx}:")
                    for key, value in item.items():
                        normalized_key = key.replace("-", "_")
                        normalized[normalized_key] = value
                        if key not in ["id", ".id"]:
                            output_lines.append(f"  {key}={value}")
                    result_data.append(normalized)
                    output_lines.append("")
                else:
                    output_lines.append(str(item))
        elif isinstance(response, dict):
            normalized = {}
            for key, value in response.items():
                normalized_key = key.replace("-", "_")
                normalized[normalized_key] = value
                output_lines.append(f"{key}={value}")
            result_data.append(normalized)
        elif response:
            output_lines.append(str(response))
        else:
            output_lines.append("Command executed successfully")

        # Update last seen
        device.status = "online"
        device.last_seen = datetime.now(timezone.utc)
        await db.commit()

        return TerminalResponse(
            success=True,
            output="\n".join(output_lines) if output_lines else "OK",
            data=result_data if result_data else None,
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        return TerminalResponse(success=False, error=f"Connection error: {sanitize_error_message(str(e))}")
    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        raw_error = str(e)
        error_msg = sanitize_error_message(raw_error)
        # Clean up common API error messages
        if "no such command prefix" in raw_error.lower():
            return TerminalResponse(success=False, error=f"Command not found: {command}\nThis menu/feature may not exist on this device.")
        elif "no such item" in error_msg:
            return TerminalResponse(success=False, error="Item not found - check the .id value")
        elif "invalid value" in error_msg:
            return TerminalResponse(success=False, error=f"Invalid value in command: {error_msg}")
        elif "expected end of command" in error_msg:
            return TerminalResponse(success=False, error="Syntax error - check command format")
        else:
            return TerminalResponse(success=False, error=error_msg)
    except (ConnectionError, TimeoutError, OSError) as e:
        logger.debug(f"Terminal command connection error for device {device_id}: {type(e).__name__}: {e}")
        return TerminalResponse(success=False, error=f"Connection error: {type(e).__name__}")
    except Exception as e:
        logger.warning(f"Unexpected error in terminal command for device {device_id}: {type(e).__name__}: {e}")
        error_msg = sanitize_error_message(str(e))
        return TerminalResponse(success=False, error=error_msg)


class SystemOperationRequest(BaseModel):
    operation: str  # "reboot" or "shutdown"


class SystemOperationResponse(BaseModel):
    success: bool
    message: str


@router.post("/{device_id}/system/reboot", response_model=SystemOperationResponse)
async def system_reboot(
    device_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Reboot a RouterOS device.
    Requires admin or superuser role.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Handle agent mode devices
    if device.connection_mode == "agent":
        from app.core.agent_manager import agent_manager

        if not agent_manager.is_connected(device.serial):
            return SystemOperationResponse(
                success=False,
                message="Agent not connected",
            )

        # Send reboot command via agent
        command_id = str(uuid.uuid4())
        result = await agent_manager.send_command(
            serial=device.serial,
            command_id=command_id,
            command_type="exec",
            command="/system/reboot",
            timeout=10
        )

        # Connection drop is expected during reboot
        return SystemOperationResponse(
            success=True,
            message="Reboot command sent successfully. Device will restart shortly.",
        )

    # Direct API connection for non-agent devices
    try:
        password = decrypt_credential(device.api_password) if device.api_password else ""

        connection = routeros_api.RouterOsApiPool(
            host=device.host,
            port=device.api_port,
            username=device.api_user,
            password=password,
            use_ssl=device.api_ssl,
            ssl_verify=device.api_ssl_verify,
            plaintext_login=True,
        )

        api = connection.get_api()

        # Execute reboot command using correct API pattern
        try:
            resource = api.get_resource("/system")
            resource.call("reboot")
        except Exception as cmd_error:
            error_str = str(cmd_error).lower()
            # Connection drop during reboot is expected and means success
            if "connection" in error_str or "socket" in error_str or "closed" in error_str:
                pass  # This is expected during reboot
            else:
                # Return the actual RouterOS error
                connection.disconnect()
                # Extract clean error message from RouterOS response
                raw_error = str(cmd_error)
                # Parse out the actual error text (e.g., "not enough permissions (9)")
                if "not enough permissions" in raw_error.lower():
                    clean_error = f"RouterOS error: not enough permissions - user '{device.api_user}' needs 'reboot' policy"
                else:
                    clean_error = f"RouterOS error: {raw_error}"
                return SystemOperationResponse(
                    success=False,
                    message=clean_error,
                )

        connection.disconnect()

        return SystemOperationResponse(
            success=True,
            message="Reboot command sent successfully. Device will restart shortly.",
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        error_str = str(e).lower()
        # Connection drop during reboot is expected
        if "connection" in error_str or "socket" in error_str or "closed" in error_str:
            return SystemOperationResponse(
                success=True,
                message="Reboot command sent. Device is restarting.",
            )
        return SystemOperationResponse(success=False, message=f"Connection error: {sanitize_error_message(str(e))}")
    except (ConnectionError, TimeoutError, OSError) as e:
        # Connection drop during reboot is expected and means success
        return SystemOperationResponse(
            success=True,
            message="Reboot command sent. Device is restarting.",
        )
    except Exception as e:
        logger.warning(f"Unexpected error during reboot of device {device_id}: {type(e).__name__}: {e}")
        # If the error is a connection drop, it likely means the reboot started
        if "connection" in str(e).lower() or "socket" in str(e).lower():
            return SystemOperationResponse(
                success=True,
                message="Reboot command sent. Device is restarting.",
            )
        return SystemOperationResponse(success=False, message=sanitize_error_message(str(e)))


@router.post("/{device_id}/system/shutdown", response_model=SystemOperationResponse)
async def system_shutdown(
    device_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Shutdown a RouterOS device.
    Requires admin or superuser role.
    WARNING: Physical access will be required to power the device back on.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Device not found",
        )

    # Handle agent mode devices
    if device.connection_mode == "agent":
        from app.core.agent_manager import agent_manager

        if not agent_manager.is_connected(device.serial):
            return SystemOperationResponse(
                success=False,
                message="Agent not connected",
            )

        # Send shutdown command via agent
        command_id = str(uuid.uuid4())
        result = await agent_manager.send_command(
            serial=device.serial,
            command_id=command_id,
            command_type="exec",
            command="/system/shutdown",
            timeout=10
        )

        # Update device status
        device.status = "offline"
        await db.commit()

        return SystemOperationResponse(
            success=True,
            message="Shutdown command sent successfully. Device will power off shortly.",
        )

    # Direct API connection for non-agent devices
    try:
        password = decrypt_credential(device.api_password) if device.api_password else ""

        connection = routeros_api.RouterOsApiPool(
            host=device.host,
            port=device.api_port,
            username=device.api_user,
            password=password,
            use_ssl=device.api_ssl,
            ssl_verify=device.api_ssl_verify,
            plaintext_login=True,
        )

        api = connection.get_api()

        # Execute shutdown command using correct API pattern
        try:
            resource = api.get_resource("/system")
            resource.call("shutdown")
        except Exception as cmd_error:
            error_str = str(cmd_error).lower()
            # Connection drop during shutdown is expected and means success
            if "connection" in error_str or "socket" in error_str or "closed" in error_str:
                pass  # This is expected during shutdown
            else:
                # Return the actual RouterOS error
                connection.disconnect()
                raw_error = str(cmd_error)
                if "not enough permissions" in raw_error.lower():
                    clean_error = f"RouterOS error: not enough permissions - user '{device.api_user}' needs 'reboot' policy"
                else:
                    clean_error = f"RouterOS error: {raw_error}"
                return SystemOperationResponse(
                    success=False,
                    message=clean_error,
                )

        connection.disconnect()

        # Update device status
        device.status = "offline"
        await db.commit()

        return SystemOperationResponse(
            success=True,
            message="Shutdown command sent successfully. Device will power off shortly.",
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        error_str = str(e).lower()
        # Connection drop during shutdown is expected
        if "connection" in error_str or "socket" in error_str or "closed" in error_str:
            device.status = "offline"
            await db.commit()
            return SystemOperationResponse(
                success=True,
                message="Shutdown command sent. Device is powering off.",
            )
        return SystemOperationResponse(success=False, message=f"Connection error: {sanitize_error_message(str(e))}")
    except (ConnectionError, TimeoutError, OSError) as e:
        # Connection drop during shutdown is expected and means success
        device.status = "offline"
        await db.commit()
        return SystemOperationResponse(
            success=True,
            message="Shutdown command sent. Device is powering off.",
        )
    except Exception as e:
        logger.warning(f"Unexpected error during shutdown of device {device_id}: {type(e).__name__}: {e}")
        # If the error is a connection drop, it likely means the shutdown started
        if "connection" in str(e).lower() or "socket" in str(e).lower():
            device.status = "offline"
            await db.commit()
            return SystemOperationResponse(
                success=True,
                message="Shutdown command sent. Device is powering off.",
            )
        return SystemOperationResponse(success=False, message=sanitize_error_message(str(e)))


# DNS Cache Flush
@router.post("/{device_id}/dns/flush", response_model=SystemOperationResponse)
async def dns_cache_flush(
    device_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Flush DNS cache on a RouterOS device.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    # Agent mode - relay through the connected container agent
    if device.connection_mode == "agent":
        from app.core.agent_manager import agent_manager

        if not device.serial or not agent_manager.is_connected(device.serial):
            return SystemOperationResponse(success=False, message="Agent not connected")

        command_id = str(uuid.uuid4())
        result = await agent_manager.send_command(
            serial=device.serial,
            command_id=command_id,
            command_type="exec",
            command="/ip/dns/cache/flush",
            timeout=10
        )
        if not result or not result.get("success", False):
            return SystemOperationResponse(
                success=False,
                message=f"DNS cache flush failed: {(result or {}).get('error') or 'no response from agent'}",
            )

        return SystemOperationResponse(
            success=True,
            message="DNS cache flushed successfully.",
        )

    try:
        connection = get_api_connection(device)
        api = connection.get_api()

        # Execute DNS cache flush using correct pattern
        resource = api.get_resource("/ip/dns/cache")
        resource.call("flush")

        connection.disconnect()

        return SystemOperationResponse(
            success=True,
            message="DNS cache flushed successfully.",
        )

    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        return SystemOperationResponse(success=False, message=f"API error: {sanitize_error_message(str(e))}")
    except Exception as e:
        return SystemOperationResponse(success=False, message=sanitize_error_message(str(e)))


# Package Update Response Model
class PackageUpdateResponse(BaseModel):
    success: bool
    message: str
    channel: Optional[str] = None
    installed_version: Optional[str] = None
    latest_version: Optional[str] = None
    update_available: Optional[bool] = None
    packages: Optional[list] = None


@router.post("/{device_id}/packages/check", response_model=PackageUpdateResponse)
async def check_package_updates(
    device_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Check for available package updates on a RouterOS device.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    if device.connection_mode == "agent":
        return PackageUpdateResponse(
            success=False,
            message="Package updates not supported for agent mode devices",
        )

    try:
        connection = get_api_connection(device)
        api = connection.get_api()

        # First check for updates
        update_resource = api.get_resource("/system/package/update")
        update_resource.call("check-for-updates")

        # Get update status
        update_info = update_resource.get()

        # Get installed packages
        package_resource = api.get_resource("/system/package")
        packages = package_resource.get()

        connection.disconnect()

        if update_info:
            info = update_info[0] if isinstance(update_info, list) else update_info
            installed = info.get("installed-version", "")
            latest = info.get("latest-version", "")
            channel = info.get("channel", "stable")

            update_available = installed != latest if installed and latest else False

            package_list = [{"name": p.get("name", ""), "version": p.get("version", "")} for p in packages] if packages else []

            return PackageUpdateResponse(
                success=True,
                message="Update check completed",
                channel=channel,
                installed_version=installed,
                latest_version=latest,
                update_available=update_available,
                packages=package_list,
            )
        else:
            return PackageUpdateResponse(
                success=True,
                message="No update information available",
                update_available=False,
            )

    except routeros_api.exceptions.RouterOsApiCommunicationError as e:
        return PackageUpdateResponse(success=False, message=f"API error: {sanitize_error_message(str(e))}")
    except Exception as e:
        return PackageUpdateResponse(success=False, message=sanitize_error_message(str(e)))


@router.post("/{device_id}/packages/install", response_model=SystemOperationResponse)
async def install_package_updates(
    device_id: int,
    db: DB,
    current_user: CurrentAdmin,
):
    """
    Install available package updates on a RouterOS device.
    Device will reboot automatically after installation.
    """
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()

    if device is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Device not found")

    if device.connection_mode == "agent":
        return SystemOperationResponse(
            success=False,
            message="Package updates not supported for agent mode devices",
        )

    try:
        connection = get_api_connection(device)
        api = connection.get_api()

        # Install updates - this will trigger a reboot
        try:
            update_resource = api.get_resource("/system/package/update")
            update_resource.call("install")
        except Exception as cmd_error:
            error_str = str(cmd_error).lower()
            # Connection drop during install is expected (device reboots)
            if "connection" in error_str or "socket" in error_str or "closed" in error_str:
                pass
            else:
                connection.disconnect()
                return SystemOperationResponse(
                    success=False,
                    message=f"RouterOS error: {sanitize_error_message(str(cmd_error))}",
                )

        connection.disconnect()

        return SystemOperationResponse(
            success=True,
            message="Update installation started. Device will reboot automatically.",
        )

    except routeros_api.exceptions.RouterOsApiConnectionError as e:
        error_str = str(e).lower()
        if "connection" in error_str or "socket" in error_str or "closed" in error_str:
            return SystemOperationResponse(
                success=True,
                message="Update installation started. Device is rebooting.",
            )
        return SystemOperationResponse(success=False, message=f"Connection error: {sanitize_error_message(str(e))}")
    except (ConnectionError, TimeoutError, OSError):
        return SystemOperationResponse(
            success=True,
            message="Update installation started. Device is rebooting.",
        )
    except Exception as e:
        if "connection" in str(e).lower() or "socket" in str(e).lower():
            return SystemOperationResponse(
                success=True,
                message="Update installation started. Device is rebooting.",
            )
        return SystemOperationResponse(success=False, message=sanitize_error_message(str(e)))
