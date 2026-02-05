"""
Settings API - manages system-wide configuration.
"""
import json
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select, delete, func, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import SystemSettings, User, SystemLog
from app.api.deps import get_current_user, require_admin, get_current_superuser
from app.core.security import encrypt_credential, decrypt_credential
from app.core.system_logger import system_logger

router = APIRouter()


# Default settings
DEFAULT_SETTINGS = {
    "mqtt_public_host": "",
    "mqtt_public_port": "1883",
    "github_enabled": "false",
    "github_token": "",
    "github_repo": "",
    # SNMP Health Check settings
    "snmp_enabled": "false",
    "snmp_version": "v2c",
    "snmp_community": "",
    "snmp_port": "161",
    "health_check_interval": "5",  # minutes
    "agent_timeout_threshold": "2",  # minutes
    # NetBox Integration settings
    "netbox_enabled": "false",
    "netbox_url": "",
    "netbox_token": "",  # encrypted
    "netbox_status_filter": "active",
    "netbox_platform_filter": "",
    "netbox_sync_interval": "30",  # minutes
    "netbox_default_api_credential_id": "",
    "netbox_default_ssh_credential_id": "",
    "netbox_default_snmp_enabled": "false",
    "netbox_default_terminal_enabled": "true",
    # Available menus setting (JSON array of menu IDs)
    "visible_menus": "",  # Empty string = all menus visible (backward compatible)
}


class PublicSettingsResponse(BaseModel):
    mqtt_public_host: str
    mqtt_public_port: str


class SettingsResponse(BaseModel):
    mqtt_public_host: str
    mqtt_public_port: str
    github_enabled: bool
    github_repo: str
    github_token_set: bool  # Don't expose actual token
    # SNMP settings
    snmp_enabled: bool
    snmp_version: str
    snmp_community_set: bool  # Don't expose actual community string
    snmp_port: str
    health_check_interval: str
    agent_timeout_threshold: str
    # NetBox settings
    netbox_enabled: bool
    netbox_url: str
    netbox_token_set: bool  # Don't expose actual token
    netbox_status_filter: str
    netbox_platform_filter: str
    netbox_sync_interval: str
    netbox_default_api_credential_id: str
    netbox_default_ssh_credential_id: str
    netbox_default_snmp_enabled: bool
    netbox_default_terminal_enabled: bool
    # Available menus
    visible_menus: list[str]


class SettingsUpdate(BaseModel):
    mqtt_public_host: str | None = None
    mqtt_public_port: str | None = None
    github_enabled: bool | None = None
    github_token: str | None = None
    github_repo: str | None = None
    # SNMP settings
    snmp_enabled: bool | None = None
    snmp_version: str | None = None
    snmp_community: str | None = None
    snmp_port: str | None = None
    health_check_interval: str | None = None
    agent_timeout_threshold: str | None = None
    # NetBox settings
    netbox_enabled: bool | None = None
    netbox_url: str | None = None
    netbox_token: str | None = None
    netbox_status_filter: str | None = None
    netbox_platform_filter: str | None = None
    netbox_sync_interval: str | None = None
    netbox_default_api_credential_id: str | None = None
    netbox_default_ssh_credential_id: str | None = None
    netbox_default_snmp_enabled: bool | None = None
    netbox_default_terminal_enabled: bool | None = None
    # Available menus
    visible_menus: list[str] | None = None


async def get_setting(db: AsyncSession, key: str, default: str = "") -> str:
    """Get a setting value from the database."""
    result = await db.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


async def set_setting(db: AsyncSession, key: str, value: str) -> None:
    """Set a setting value in the database."""
    result = await db.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()

    if setting:
        setting.value = value
    else:
        setting = SystemSettings(key=key, value=value)
        db.add(setting)


@router.get("/public", response_model=PublicSettingsResponse)
async def get_public_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get MQTT settings for agent script generation. Requires authentication."""
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])

    return PublicSettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
    )


@router.get("", response_model=SettingsResponse)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get all settings (requires auth)."""
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])
    github_enabled = await get_setting(db, "github_enabled", DEFAULT_SETTINGS["github_enabled"])
    github_token = await get_setting(db, "github_token", DEFAULT_SETTINGS["github_token"])
    github_repo = await get_setting(db, "github_repo", DEFAULT_SETTINGS["github_repo"])

    # SNMP settings
    snmp_enabled = await get_setting(db, "snmp_enabled", DEFAULT_SETTINGS["snmp_enabled"])
    snmp_version = await get_setting(db, "snmp_version", DEFAULT_SETTINGS["snmp_version"])
    snmp_community = await get_setting(db, "snmp_community", DEFAULT_SETTINGS["snmp_community"])
    snmp_port = await get_setting(db, "snmp_port", DEFAULT_SETTINGS["snmp_port"])
    health_check_interval = await get_setting(db, "health_check_interval", DEFAULT_SETTINGS["health_check_interval"])
    agent_timeout_threshold = await get_setting(db, "agent_timeout_threshold", DEFAULT_SETTINGS["agent_timeout_threshold"])

    # NetBox settings
    netbox_enabled = await get_setting(db, "netbox_enabled", DEFAULT_SETTINGS["netbox_enabled"])
    netbox_url = await get_setting(db, "netbox_url", DEFAULT_SETTINGS["netbox_url"])
    netbox_token = await get_setting(db, "netbox_token", DEFAULT_SETTINGS["netbox_token"])
    netbox_status_filter = await get_setting(db, "netbox_status_filter", DEFAULT_SETTINGS["netbox_status_filter"])
    netbox_platform_filter = await get_setting(db, "netbox_platform_filter", DEFAULT_SETTINGS["netbox_platform_filter"])
    netbox_sync_interval = await get_setting(db, "netbox_sync_interval", DEFAULT_SETTINGS["netbox_sync_interval"])
    netbox_default_api_credential_id = await get_setting(db, "netbox_default_api_credential_id", DEFAULT_SETTINGS["netbox_default_api_credential_id"])
    netbox_default_ssh_credential_id = await get_setting(db, "netbox_default_ssh_credential_id", DEFAULT_SETTINGS["netbox_default_ssh_credential_id"])
    netbox_default_snmp_enabled = await get_setting(db, "netbox_default_snmp_enabled", DEFAULT_SETTINGS["netbox_default_snmp_enabled"])
    netbox_default_terminal_enabled = await get_setting(db, "netbox_default_terminal_enabled", DEFAULT_SETTINGS["netbox_default_terminal_enabled"])

    # Available menus - parse JSON array
    visible_menus_str = await get_setting(db, "visible_menus", DEFAULT_SETTINGS["visible_menus"])
    try:
        visible_menus = json.loads(visible_menus_str) if visible_menus_str else []
    except json.JSONDecodeError:
        visible_menus = []

    return SettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
        github_enabled=github_enabled == "true",
        github_repo=github_repo,
        github_token_set=bool(github_token),
        snmp_enabled=snmp_enabled == "true",
        snmp_version=snmp_version,
        snmp_community_set=bool(snmp_community),
        snmp_port=snmp_port,
        health_check_interval=health_check_interval,
        agent_timeout_threshold=agent_timeout_threshold,
        netbox_enabled=netbox_enabled == "true",
        netbox_url=netbox_url,
        netbox_token_set=bool(netbox_token),
        netbox_status_filter=netbox_status_filter,
        netbox_platform_filter=netbox_platform_filter,
        netbox_sync_interval=netbox_sync_interval,
        netbox_default_api_credential_id=netbox_default_api_credential_id,
        netbox_default_ssh_credential_id=netbox_default_ssh_credential_id,
        netbox_default_snmp_enabled=netbox_default_snmp_enabled == "true",
        netbox_default_terminal_enabled=netbox_default_terminal_enabled == "true",
        visible_menus=visible_menus,
    )


@router.put("", response_model=SettingsResponse)
async def update_settings(
    data: SettingsUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Update settings (requires admin)."""
    if data.mqtt_public_host is not None:
        await set_setting(db, "mqtt_public_host", data.mqtt_public_host)

    if data.mqtt_public_port is not None:
        await set_setting(db, "mqtt_public_port", data.mqtt_public_port)

    if data.github_enabled is not None:
        await set_setting(db, "github_enabled", "true" if data.github_enabled else "false")

    if data.github_token is not None:
        # Encrypt token before storing
        if data.github_token:
            await set_setting(db, "github_token", encrypt_credential(data.github_token))
        else:
            await set_setting(db, "github_token", "")

    if data.github_repo is not None:
        await set_setting(db, "github_repo", data.github_repo)

    # SNMP settings
    if data.snmp_enabled is not None:
        await set_setting(db, "snmp_enabled", "true" if data.snmp_enabled else "false")

    if data.snmp_version is not None:
        await set_setting(db, "snmp_version", data.snmp_version)

    if data.snmp_community is not None:
        # Encrypt community string before storing
        if data.snmp_community:
            await set_setting(db, "snmp_community", encrypt_credential(data.snmp_community))
        else:
            await set_setting(db, "snmp_community", "")

    if data.snmp_port is not None:
        await set_setting(db, "snmp_port", data.snmp_port)

    if data.health_check_interval is not None:
        await set_setting(db, "health_check_interval", data.health_check_interval)

    if data.agent_timeout_threshold is not None:
        await set_setting(db, "agent_timeout_threshold", data.agent_timeout_threshold)

    # NetBox settings
    if data.netbox_enabled is not None:
        await set_setting(db, "netbox_enabled", "true" if data.netbox_enabled else "false")

    if data.netbox_url is not None:
        await set_setting(db, "netbox_url", data.netbox_url)

    if data.netbox_token is not None:
        # Encrypt token before storing
        if data.netbox_token:
            await set_setting(db, "netbox_token", encrypt_credential(data.netbox_token))
        else:
            await set_setting(db, "netbox_token", "")

    if data.netbox_status_filter is not None:
        await set_setting(db, "netbox_status_filter", data.netbox_status_filter)

    if data.netbox_platform_filter is not None:
        await set_setting(db, "netbox_platform_filter", data.netbox_platform_filter)

    if data.netbox_sync_interval is not None:
        await set_setting(db, "netbox_sync_interval", data.netbox_sync_interval)

    if data.netbox_default_api_credential_id is not None:
        await set_setting(db, "netbox_default_api_credential_id", data.netbox_default_api_credential_id)

    if data.netbox_default_ssh_credential_id is not None:
        await set_setting(db, "netbox_default_ssh_credential_id", data.netbox_default_ssh_credential_id)

    if data.netbox_default_snmp_enabled is not None:
        await set_setting(db, "netbox_default_snmp_enabled", "true" if data.netbox_default_snmp_enabled else "false")

    if data.netbox_default_terminal_enabled is not None:
        await set_setting(db, "netbox_default_terminal_enabled", "true" if data.netbox_default_terminal_enabled else "false")

    # Available menus - store as JSON array
    if data.visible_menus is not None:
        await set_setting(db, "visible_menus", json.dumps(data.visible_menus))

    await db.commit()

    # Log settings change
    changed_fields = [k for k, v in data.model_dump(exclude_unset=True).items() if v is not None]
    if changed_fields:
        # Don't include sensitive values in log details
        safe_fields = [f for f in changed_fields if "token" not in f and "password" not in f and "community" not in f]
        await system_logger.info(
            category="settings",
            message=f"System settings updated: {', '.join(changed_fields)}",
            details={"fields_changed": safe_fields},
            user_id=current_user.id if current_user else None,
        )

    # Return updated settings
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])
    github_enabled = await get_setting(db, "github_enabled", DEFAULT_SETTINGS["github_enabled"])
    github_token = await get_setting(db, "github_token", DEFAULT_SETTINGS["github_token"])
    github_repo = await get_setting(db, "github_repo", DEFAULT_SETTINGS["github_repo"])

    # SNMP settings
    snmp_enabled = await get_setting(db, "snmp_enabled", DEFAULT_SETTINGS["snmp_enabled"])
    snmp_version = await get_setting(db, "snmp_version", DEFAULT_SETTINGS["snmp_version"])
    snmp_community = await get_setting(db, "snmp_community", DEFAULT_SETTINGS["snmp_community"])
    snmp_port = await get_setting(db, "snmp_port", DEFAULT_SETTINGS["snmp_port"])
    health_check_interval = await get_setting(db, "health_check_interval", DEFAULT_SETTINGS["health_check_interval"])
    agent_timeout_threshold = await get_setting(db, "agent_timeout_threshold", DEFAULT_SETTINGS["agent_timeout_threshold"])

    # NetBox settings
    netbox_enabled = await get_setting(db, "netbox_enabled", DEFAULT_SETTINGS["netbox_enabled"])
    netbox_url = await get_setting(db, "netbox_url", DEFAULT_SETTINGS["netbox_url"])
    netbox_token = await get_setting(db, "netbox_token", DEFAULT_SETTINGS["netbox_token"])
    netbox_status_filter = await get_setting(db, "netbox_status_filter", DEFAULT_SETTINGS["netbox_status_filter"])
    netbox_platform_filter = await get_setting(db, "netbox_platform_filter", DEFAULT_SETTINGS["netbox_platform_filter"])
    netbox_sync_interval = await get_setting(db, "netbox_sync_interval", DEFAULT_SETTINGS["netbox_sync_interval"])
    netbox_default_api_credential_id = await get_setting(db, "netbox_default_api_credential_id", DEFAULT_SETTINGS["netbox_default_api_credential_id"])
    netbox_default_ssh_credential_id = await get_setting(db, "netbox_default_ssh_credential_id", DEFAULT_SETTINGS["netbox_default_ssh_credential_id"])
    netbox_default_snmp_enabled = await get_setting(db, "netbox_default_snmp_enabled", DEFAULT_SETTINGS["netbox_default_snmp_enabled"])
    netbox_default_terminal_enabled = await get_setting(db, "netbox_default_terminal_enabled", DEFAULT_SETTINGS["netbox_default_terminal_enabled"])

    # Available menus - parse JSON array
    visible_menus_str = await get_setting(db, "visible_menus", DEFAULT_SETTINGS["visible_menus"])
    try:
        visible_menus = json.loads(visible_menus_str) if visible_menus_str else []
    except json.JSONDecodeError:
        visible_menus = []

    return SettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
        github_enabled=github_enabled == "true",
        github_repo=github_repo,
        github_token_set=bool(github_token),
        snmp_enabled=snmp_enabled == "true",
        snmp_version=snmp_version,
        snmp_community_set=bool(snmp_community),
        snmp_port=snmp_port,
        health_check_interval=health_check_interval,
        agent_timeout_threshold=agent_timeout_threshold,
        netbox_enabled=netbox_enabled == "true",
        netbox_url=netbox_url,
        netbox_token_set=bool(netbox_token),
        netbox_status_filter=netbox_status_filter,
        netbox_platform_filter=netbox_platform_filter,
        netbox_sync_interval=netbox_sync_interval,
        netbox_default_api_credential_id=netbox_default_api_credential_id,
        netbox_default_ssh_credential_id=netbox_default_ssh_credential_id,
        netbox_default_snmp_enabled=netbox_default_snmp_enabled == "true",
        netbox_default_terminal_enabled=netbox_default_terminal_enabled == "true",
        visible_menus=visible_menus,
    )


class GitHubTestResponse(BaseModel):
    success: bool
    message: str


@router.post("/github/test", response_model=GitHubTestResponse)
async def test_github_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Test GitHub connection with current settings."""
    from app.core.github import GitHubClient

    github_token_encrypted = await get_setting(db, "github_token", "")
    github_repo = await get_setting(db, "github_repo", "")

    if not github_token_encrypted:
        return GitHubTestResponse(success=False, message="GitHub token not configured")

    if not github_repo:
        return GitHubTestResponse(success=False, message="GitHub repository not configured")

    # Decrypt token
    github_token = decrypt_credential(github_token_encrypted)

    client = GitHubClient(token=github_token, repo=github_repo)
    success, message = await client.test_connection()

    return GitHubTestResponse(success=success, message=message)


# ============== NetBox Integration API ==============

class NetBoxTestResponse(BaseModel):
    success: bool
    message: str
    version: str | None = None


class NetBoxFetchResponse(BaseModel):
    success: bool
    message: str
    created: int = 0
    updated: int = 0
    unchanged: int = 0
    total: int = 0


@router.post("/netbox/test", response_model=NetBoxTestResponse)
async def test_netbox_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Test NetBox connection with current settings."""
    from app.core.netbox_client import NetBoxClient

    netbox_url = await get_setting(db, "netbox_url", "")
    netbox_token_encrypted = await get_setting(db, "netbox_token", "")

    if not netbox_url:
        return NetBoxTestResponse(success=False, message="NetBox URL not configured")

    if not netbox_token_encrypted:
        return NetBoxTestResponse(success=False, message="NetBox token not configured")

    # Decrypt token
    netbox_token = decrypt_credential(netbox_token_encrypted)

    client = NetBoxClient(url=netbox_url, token=netbox_token)
    result = await client.test_connection()

    return NetBoxTestResponse(
        success=result.success,
        message=result.message,
        version=result.version,
    )


@router.post("/netbox/fetch", response_model=NetBoxFetchResponse)
async def fetch_netbox_devices(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Manually trigger a NetBox device sync."""
    from app.core.netbox_scheduler import netbox_scheduler

    result = await netbox_scheduler.sync_now()

    return NetBoxFetchResponse(
        success=result.get("success", False),
        message=result.get("message", ""),
        created=result.get("created", 0),
        updated=result.get("updated", 0),
        unchanged=result.get("unchanged", 0),
        total=result.get("total", 0),
    )


# ============== System Logs API ==============

LogLevel = Literal["debug", "info", "warning", "error", "critical"]
LogCategory = Literal[
    "health_check", "connection", "command", "agent", "auth",
    "device", "backup", "enrollment", "settings", "user", "staging", "netbox",
]


class SystemLogResponse(BaseModel):
    id: int
    level: str
    category: str
    message: str
    details: dict | None = None
    device_id: int | None = None
    user_id: int | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class SystemLogsListResponse(BaseModel):
    logs: list[SystemLogResponse]
    total: int


@router.get("/logs", response_model=SystemLogsListResponse)
async def get_system_logs(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    level: LogLevel | None = Query(None, description="Filter by log level"),
    category: LogCategory | None = Query(None, description="Filter by category"),
    device_id: int | None = Query(None, description="Filter by device ID"),
    search: str | None = Query(None, description="Search in message text"),
    start_date: datetime | None = Query(None, description="Filter logs after this date"),
    end_date: datetime | None = Query(None, description="Filter logs before this date"),
    skip: int = Query(0, ge=0, description="Number of logs to skip"),
    limit: int = Query(50, ge=1, le=200, description="Maximum logs to return"),
):
    """Get system logs with filtering and pagination."""
    # Build query with filters
    query = select(SystemLog)

    filters = []
    if level:
        filters.append(SystemLog.level == level)
    if category:
        filters.append(SystemLog.category == category)
    if device_id:
        filters.append(SystemLog.device_id == device_id)
    if search:
        filters.append(SystemLog.message.ilike(f"%{search}%"))
    if start_date:
        filters.append(SystemLog.created_at >= start_date)
    if end_date:
        filters.append(SystemLog.created_at <= end_date)

    if filters:
        query = query.where(and_(*filters))

    # Get total count
    count_query = select(func.count()).select_from(query.subquery())
    total_result = await db.execute(count_query)
    total = total_result.scalar() or 0

    # Get paginated results ordered by created_at DESC
    query = query.order_by(SystemLog.created_at.desc()).offset(skip).limit(limit)
    result = await db.execute(query)
    logs = result.scalars().all()

    return SystemLogsListResponse(
        logs=[SystemLogResponse.model_validate(log) for log in logs],
        total=total,
    )


@router.delete("/logs")
async def clear_system_logs(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_superuser),
):
    """Clear all system logs. Requires superuser role."""
    await db.execute(delete(SystemLog))
    await db.commit()
    return {"message": "All system logs cleared"}


class LogStatsResponse(BaseModel):
    total: int
    by_level: dict[str, int]
    by_category: dict[str, int]
    oldest_log: datetime | None = None
    newest_log: datetime | None = None


@router.get("/logs/stats", response_model=LogStatsResponse)
async def get_log_stats(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get statistics about system logs."""
    # Total count
    total_result = await db.execute(select(func.count(SystemLog.id)))
    total = total_result.scalar() or 0

    # Count by level
    level_result = await db.execute(
        select(SystemLog.level, func.count(SystemLog.id))
        .group_by(SystemLog.level)
    )
    by_level = {row[0]: row[1] for row in level_result.all()}

    # Count by category
    category_result = await db.execute(
        select(SystemLog.category, func.count(SystemLog.id))
        .group_by(SystemLog.category)
    )
    by_category = {row[0]: row[1] for row in category_result.all()}

    # Date range
    oldest_result = await db.execute(
        select(func.min(SystemLog.created_at))
    )
    oldest_log = oldest_result.scalar()

    newest_result = await db.execute(
        select(func.max(SystemLog.created_at))
    )
    newest_log = newest_result.scalar()

    return LogStatsResponse(
        total=total,
        by_level=by_level,
        by_category=by_category,
        oldest_log=oldest_log,
        newest_log=newest_log,
    )
