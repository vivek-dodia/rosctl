"""
Settings API - manages system-wide configuration.
"""
import json
import logging
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select, delete, func, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import SystemSettings, User, SystemLog
from app.api.deps import get_current_user, require_admin, get_current_superuser
from app.core.security import encrypt_credential, decrypt_credential
from app.core.system_logger import system_logger
from app.core.netbox_client import NetBoxClient
from app.core.netbox_scheduler import netbox_scheduler
from app.core.kea_client import KeaClient
from app.core.kea_scheduler import kea_scheduler
from app.core.device_roles import parse_role_overrides, remap_netbox_roles
from app.core.transports import parse_flag, transports
from app.api.firmware import valid_min_version
from app.database import async_session_maker

logger = logging.getLogger(__name__)

router = APIRouter()


# Default settings
DEFAULT_SETTINGS = {
    # Agent connection methods. Off closes the method completely (see core/transports.py)
    "container_agent_enabled": "true",
    "mqtt_agent_enabled": "true",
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
    # Devices running a RouterOS release older than this are flagged as needing an update
    "firmware_min_version": "7.20",
    # Ping cadence per device role (seconds, ≥ 30). Core gear is watched closely; APs and CPEs less often.
    "health_ping_interval_router": "30",
    "health_ping_interval_switch": "60",
    "health_ping_interval_ap": "120",
    "health_ping_interval_cpe": "300",
    "health_ping_interval_oob": "120",
    "health_ping_interval_other": "120",
    # NetBox Integration settings
    "justcall_enabled": "false",       # copy the phone system's call log (Calls page)
    "justcall_api_key": "",            # encrypted
    "justcall_api_secret": "",         # encrypted
    "justcall_sync_interval": "5",     # minutes
    "vikunja_enabled": "false",        # tickets are stored as tasks in Vikunja (Tickets page)
    "vikunja_url": "",                 # e.g. http://vikunja:3456
    "vikunja_api_token": "",           # encrypted
    "vikunja_project_id": "",          # the Vikunja project that holds the tickets
    "netbox_enabled": "false",
    # JSON object: NetBox role name → rosctl role (router|switch|ap|cpe|other); overrides the built-in substring match
    "netbox_role_map": "{}",
    "netbox_url": "",
    "netbox_token": "",  # encrypted
    "netbox_status_filter": "active",
    "netbox_platform_filter": "",
    "netbox_sync_interval": "30",  # minutes
    "netbox_default_api_credential_id": "",
    "netbox_default_ssh_credential_id": "",
    "netbox_default_snmp_enabled": "false",
    "netbox_default_terminal_enabled": "true",
    # Kea DHCP integration settings (leases → pending devices)
    "kea_enabled": "false",
    "kea_url": "",  # Kea Control Agent base URL, e.g. http://kea.example.com:8000
    "kea_username": "",  # HTTP Basic auth for the Control Agent (optional)
    "kea_password": "",  # encrypted
    "kea_sync_interval": "15",  # minutes
    # WiFi client collector: reads AP registration tables to tie clients to APs and chart clients over time
    "wifi_collect_enabled": "true",
    "wifi_collect_interval": "5",  # minutes
    # OOB usage collector: samples LTE / WireGuard byte counters on `oob`-role devices for month-to-date usage
    "oob_usage_enabled": "true",
    "oob_usage_interval": "30",  # minutes (minimum 5); every read travels over the metered link
    # Uplink traffic collector: samples the uplink byte counters of switches and routers for the traffic chart
    "uplink_traffic_enabled": "true",
    "uplink_traffic_interval": "5",  # minutes (minimum 1)
    "kea_subnet_filter": "",  # comma-separated Kea subnet IDs and/or CIDRs; empty = all subnets
    "kea_match_netbox": "true",  # active NetBox devices of the role below with no primary IP get their address from a lease
    "kea_netbox_role": "Access Point",  # required: only this NetBox role is DHCP-addressed; empty disables the match
    "kea_netbox_prefix_role": "",  # NetBox IPAM role slug of per-site CGNAT prefixes; drives the Kea DHCP Leases page
    "kea_ap_hostname_pattern": "",  # fallback discovery for hosts not in NetBox → access point
    "kea_cpe_hostname_pattern": "",  # fallback discovery for hosts not in NetBox → CPE
    "kea_default_api_credential_id": "",
    "kea_default_ssh_credential_id": "",
    "kea_default_site_id": "",
    "kea_default_snmp_enabled": "false",
    "kea_default_terminal_enabled": "true",
    # Available menus setting (JSON array of menu IDs)
    "visible_menus": "",  # Empty string = all menus visible (backward compatible)
}


class PublicSettingsResponse(BaseModel):
    mqtt_public_host: str
    mqtt_public_port: str
    container_agent_enabled: bool
    mqtt_agent_enabled: bool


class SettingsResponse(BaseModel):
    container_agent_enabled: bool
    mqtt_agent_enabled: bool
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
    firmware_min_version: str
    health_ping_interval_router: str
    health_ping_interval_switch: str
    health_ping_interval_ap: str
    health_ping_interval_cpe: str
    health_ping_interval_oob: str
    health_ping_interval_other: str
    # NetBox settings
    justcall_enabled: bool
    justcall_api_key_set: bool      # the key and secret themselves are never returned
    justcall_api_secret_set: bool
    justcall_sync_interval: str
    vikunja_enabled: bool
    vikunja_url: str
    vikunja_api_token_set: bool     # the token itself is never returned
    vikunja_project_id: str
    netbox_enabled: bool
    netbox_role_map: str  # JSON object, see DEFAULT_SETTINGS
    netbox_url: str
    netbox_token_set: bool  # Don't expose actual token
    netbox_status_filter: str
    netbox_platform_filter: str
    netbox_sync_interval: str
    netbox_default_api_credential_id: str
    netbox_default_ssh_credential_id: str
    netbox_default_snmp_enabled: bool
    netbox_default_terminal_enabled: bool
    # Kea settings
    kea_enabled: bool
    kea_url: str
    kea_username: str
    kea_password_set: bool  # Don't expose the password
    kea_sync_interval: str
    kea_subnet_filter: str
    kea_match_netbox: bool
    kea_netbox_role: str
    kea_netbox_prefix_role: str
    kea_ap_hostname_pattern: str
    kea_cpe_hostname_pattern: str
    kea_default_api_credential_id: str
    kea_default_ssh_credential_id: str
    kea_default_site_id: str
    kea_default_snmp_enabled: bool
    kea_default_terminal_enabled: bool
    # Available menus
    visible_menus: list[str]


class SettingsUpdate(BaseModel):
    container_agent_enabled: bool | None = None
    mqtt_agent_enabled: bool | None = None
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
    firmware_min_version: str | None = None
    health_ping_interval_router: str | None = None
    health_ping_interval_switch: str | None = None
    health_ping_interval_ap: str | None = None
    health_ping_interval_cpe: str | None = None
    health_ping_interval_oob: str | None = None
    health_ping_interval_other: str | None = None
    # NetBox settings
    justcall_enabled: bool | None = None
    justcall_api_key: str | None = Field(None, max_length=200)
    justcall_api_secret: str | None = Field(None, max_length=200)
    justcall_sync_interval: str | None = Field(None, max_length=5)
    vikunja_enabled: bool | None = None
    vikunja_url: str | None = Field(None, max_length=255)
    vikunja_api_token: str | None = Field(None, max_length=200)
    vikunja_project_id: str | None = Field(None, max_length=10)
    netbox_enabled: bool | None = None
    netbox_role_map: str | None = Field(None, max_length=10000)
    netbox_url: str | None = None
    netbox_token: str | None = None
    netbox_status_filter: str | None = None
    netbox_platform_filter: str | None = None
    netbox_sync_interval: str | None = None
    netbox_default_api_credential_id: str | None = None
    netbox_default_ssh_credential_id: str | None = None
    netbox_default_snmp_enabled: bool | None = None
    netbox_default_terminal_enabled: bool | None = None
    # Kea settings
    kea_enabled: bool | None = None
    kea_url: str | None = None
    kea_username: str | None = None
    kea_password: str | None = None  # plaintext in; stored encrypted; "" clears
    kea_sync_interval: str | None = None
    kea_subnet_filter: str | None = None
    kea_match_netbox: bool | None = None
    kea_netbox_role: str | None = None
    kea_netbox_prefix_role: str | None = None
    kea_ap_hostname_pattern: str | None = None
    kea_cpe_hostname_pattern: str | None = None
    kea_default_api_credential_id: str | None = None
    kea_default_ssh_credential_id: str | None = None
    kea_default_site_id: str | None = None
    kea_default_snmp_enabled: bool | None = None
    kea_default_terminal_enabled: bool | None = None
    # Available menus
    visible_menus: list[str] | None = None


async def get_setting(db: AsyncSession, key: str, default: str = "") -> str:
    """Get a single setting value from the database."""
    result = await db.execute(
        select(SystemSettings).where(SystemSettings.key == key)
    )
    setting = result.scalar_one_or_none()
    return setting.value if setting else default


async def get_all_settings(db: AsyncSession) -> dict[str, str]:
    """Load all settings in a single query. Returns {key: value} dict."""
    result = await db.execute(select(SystemSettings))
    return {s.key: s.value for s in result.scalars()}


def _build_settings_response(settings: dict[str, str]) -> "SettingsResponse":
    """Build SettingsResponse from a settings dict (single reusable helper)."""
    def g(key: str) -> str:
        return settings.get(key, DEFAULT_SETTINGS.get(key, ""))

    visible_menus_str = g("visible_menus")
    try:
        visible_menus = json.loads(visible_menus_str) if visible_menus_str else []
    except json.JSONDecodeError:
        visible_menus = []

    return SettingsResponse(
        container_agent_enabled=parse_flag(g("container_agent_enabled")),
        mqtt_agent_enabled=parse_flag(g("mqtt_agent_enabled")),
        mqtt_public_host=g("mqtt_public_host"),
        mqtt_public_port=g("mqtt_public_port"),
        github_enabled=g("github_enabled") == "true",
        github_repo=g("github_repo"),
        github_token_set=bool(g("github_token")),
        snmp_enabled=g("snmp_enabled") == "true",
        snmp_version=g("snmp_version"),
        snmp_community_set=bool(g("snmp_community")),
        snmp_port=g("snmp_port"),
        health_check_interval=g("health_check_interval"),
        agent_timeout_threshold=g("agent_timeout_threshold"),
        firmware_min_version=g("firmware_min_version"),
        health_ping_interval_router=g("health_ping_interval_router"),
        health_ping_interval_switch=g("health_ping_interval_switch"),
        health_ping_interval_ap=g("health_ping_interval_ap"),
        health_ping_interval_cpe=g("health_ping_interval_cpe"),
        health_ping_interval_oob=g("health_ping_interval_oob"),
        health_ping_interval_other=g("health_ping_interval_other"),
        justcall_enabled=g("justcall_enabled") == "true",
        justcall_api_key_set=bool(g("justcall_api_key")),
        justcall_api_secret_set=bool(g("justcall_api_secret")),
        justcall_sync_interval=g("justcall_sync_interval"),
        vikunja_enabled=g("vikunja_enabled") == "true",
        vikunja_url=g("vikunja_url"),
        vikunja_api_token_set=bool(g("vikunja_api_token")),
        vikunja_project_id=g("vikunja_project_id"),
        netbox_enabled=g("netbox_enabled") == "true",
        netbox_role_map=g("netbox_role_map") or "{}",
        netbox_url=g("netbox_url"),
        netbox_token_set=bool(g("netbox_token")),
        netbox_status_filter=g("netbox_status_filter"),
        netbox_platform_filter=g("netbox_platform_filter"),
        netbox_sync_interval=g("netbox_sync_interval"),
        netbox_default_api_credential_id=g("netbox_default_api_credential_id"),
        netbox_default_ssh_credential_id=g("netbox_default_ssh_credential_id"),
        netbox_default_snmp_enabled=g("netbox_default_snmp_enabled") == "true",
        netbox_default_terminal_enabled=g("netbox_default_terminal_enabled") == "true",
        kea_enabled=g("kea_enabled") == "true",
        kea_url=g("kea_url"),
        kea_username=g("kea_username"),
        kea_password_set=bool(g("kea_password")),
        kea_sync_interval=g("kea_sync_interval"),
        kea_subnet_filter=g("kea_subnet_filter"),
        kea_match_netbox=g("kea_match_netbox") == "true",
        kea_netbox_role=g("kea_netbox_role"),
        kea_netbox_prefix_role=g("kea_netbox_prefix_role"),
        kea_ap_hostname_pattern=g("kea_ap_hostname_pattern"),
        kea_cpe_hostname_pattern=g("kea_cpe_hostname_pattern"),
        kea_default_api_credential_id=g("kea_default_api_credential_id"),
        kea_default_ssh_credential_id=g("kea_default_ssh_credential_id"),
        kea_default_site_id=g("kea_default_site_id"),
        kea_default_snmp_enabled=g("kea_default_snmp_enabled") == "true",
        kea_default_terminal_enabled=g("kea_default_terminal_enabled") == "true",
        visible_menus=visible_menus,
    )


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
    settings = await get_all_settings(db)

    return PublicSettingsResponse(
        mqtt_public_host=settings.get("mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"]),
        mqtt_public_port=settings.get("mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"]),
        container_agent_enabled=parse_flag(settings.get("container_agent_enabled")),
        mqtt_agent_enabled=parse_flag(settings.get("mqtt_agent_enabled")),
    )


@router.get("", response_model=SettingsResponse)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get all settings (requires auth). Single query instead of N+1."""
    settings = await get_all_settings(db)
    return _build_settings_response(settings)


@router.put("", response_model=SettingsResponse)
async def update_settings(
    data: SettingsUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Update settings (requires admin)."""
    transports_changed = False
    for key in ("container_agent_enabled", "mqtt_agent_enabled"):
        value = getattr(data, key)
        if value is not None:
            await set_setting(db, key, "true" if value else "false")
            transports_changed = True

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

    if data.firmware_min_version is not None:
        minimum = data.firmware_min_version.strip()
        if not valid_min_version(minimum):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Minimum RouterOS version must look like 7.20 or 7.20.4",
            )
        await set_setting(db, "firmware_min_version", minimum)

    # Per-role ping cadence (seconds). Clamped to the scheduler's 30 s tick; non-numeric input is ignored
    for role in ("router", "switch", "ap", "cpe", "oob", "other"):
        value = getattr(data, f"health_ping_interval_{role}")
        if value is not None and value.strip().isdigit():
            await set_setting(db, f"health_ping_interval_{role}", str(max(30, int(value.strip()))))

    # JustCall (phone system): an empty key or secret clears it
    if data.justcall_enabled is not None:
        await set_setting(db, "justcall_enabled", "true" if data.justcall_enabled else "false")
    for field in ("justcall_api_key", "justcall_api_secret"):
        value = getattr(data, field)
        if value is not None:
            await set_setting(db, field, encrypt_credential(value.strip()) if value.strip() else "")
    if data.justcall_sync_interval is not None and data.justcall_sync_interval.strip().isdigit():
        await set_setting(db, "justcall_sync_interval", str(min(1440, max(1, int(data.justcall_sync_interval.strip())))))

    # Vikunja (tickets): an empty token clears it
    if data.vikunja_enabled is not None:
        await set_setting(db, "vikunja_enabled", "true" if data.vikunja_enabled else "false")
    if data.vikunja_url is not None:
        url = data.vikunja_url.strip().rstrip("/")
        if url and not url.lower().startswith(("http://", "https://")):
            raise HTTPException(status_code=400, detail="The Vikunja URL must start with http:// or https://")
        await set_setting(db, "vikunja_url", url)
    if data.vikunja_api_token is not None:
        token = data.vikunja_api_token.strip()
        await set_setting(db, "vikunja_api_token", encrypt_credential(token) if token else "")
    if data.vikunja_project_id is not None and (data.vikunja_project_id.strip().isdigit() or not data.vikunja_project_id.strip()):
        await set_setting(db, "vikunja_project_id", data.vikunja_project_id.strip())

    # NetBox settings
    if data.netbox_enabled is not None:
        await set_setting(db, "netbox_enabled", "true" if data.netbox_enabled else "false")

    remap_roles = False
    if data.netbox_role_map is not None:
        # Validate and normalise before storing: only known roles, keys lower-cased
        cleaned = parse_role_overrides(data.netbox_role_map)
        if data.netbox_role_map.strip() and data.netbox_role_map.strip() != "{}" and not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="netbox_role_map must be a JSON object of NetBox role name → router|switch|ap|cpe|other",
            )
        serialized = json.dumps(cleaned, sort_keys=True)
        if serialized != (await get_setting(db, "netbox_role_map") or "{}"):
            await set_setting(db, "netbox_role_map", serialized)
            remap_roles = True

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

    # Kea settings
    if data.kea_password is not None:
        await set_setting(db, "kea_password", encrypt_credential(data.kea_password) if data.kea_password else "")
    for key in (
        "kea_url", "kea_username", "kea_sync_interval", "kea_subnet_filter", "kea_netbox_role", "kea_netbox_prefix_role",
        "kea_ap_hostname_pattern", "kea_cpe_hostname_pattern",
        "kea_default_api_credential_id", "kea_default_ssh_credential_id", "kea_default_site_id",
    ):
        value = getattr(data, key)
        if value is not None:
            await set_setting(db, key, value.strip() if isinstance(value, str) else value)
    for key in ("kea_enabled", "kea_match_netbox", "kea_default_snmp_enabled", "kea_default_terminal_enabled"):
        value = getattr(data, key)
        if value is not None:
            await set_setting(db, key, "true" if value else "false")

    # Available menus - store as JSON array
    if data.visible_menus is not None:
        await set_setting(db, "visible_menus", json.dumps(data.visible_menus))

    await db.commit()

    # Open or close the agent connection methods now, not at the next restart
    if transports_changed:
        current = await get_all_settings(db)
        done = await transports.apply(
            container_agent=parse_flag(current.get("container_agent_enabled")),
            mqtt_agent=parse_flag(current.get("mqtt_agent_enabled")),
        )
        await system_logger.warning(
            category="settings",
            message=(
                f"Agent connection methods: container agent "
                f"{'enabled' if transports.container_agent_enabled else 'disabled'}, MQTT agent "
                f"{'enabled' if transports.mqtt_agent_enabled else 'disabled'}"
            ),
            details=done,
            user_id=current_user.id if current_user else None,
        )

    # A changed role mapping re-classifies every adopted NetBox device (manual roles untouched)
    if remap_roles:
        remapped = await remap_netbox_roles(async_session_maker)
        logger.info(f"NetBox role mapping changed: {remapped} device(s) re-classified")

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

    # Return updated settings (single query)
    settings = await get_all_settings(db)
    return _build_settings_response(settings)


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


class JustCallStatus(BaseModel):
    success: bool
    message: str
    last_sync: datetime | None = None


@router.post("/justcall/test", response_model=JustCallStatus)
async def test_justcall_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Check the saved JustCall key and secret by reading the call log."""
    from app.core.calls_sync import justcall_scheduler
    from app.core.justcall import JustCallClient, JustCallError
    key, secret = await get_setting(db, "justcall_api_key", ""), await get_setting(db, "justcall_api_secret", "")
    if not key or not secret:
        return JustCallStatus(success=False, message="JustCall API key and secret are not both saved")
    try:
        client = JustCallClient(decrypt_credential(key), decrypt_credential(secret))
    except Exception:
        return JustCallStatus(success=False, message="The stored JustCall credentials cannot be decrypted. Re-enter them and save.")
    try:
        total = await client.test()
    except JustCallError as error:
        return JustCallStatus(success=False, message=str(error), last_sync=justcall_scheduler.last_sync)
    return JustCallStatus(success=True, message=f"Connected. JustCall holds {total:,} calls.", last_sync=justcall_scheduler.last_sync)


@router.post("/vikunja/test", response_model=JustCallStatus)
async def test_vikunja_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Check the saved Vikunja address, token and project by reading the project."""
    from app.core.tickets_sync import ticket_scheduler, vikunja_settings
    from app.core.vikunja import VikunjaClient, VikunjaError
    saved = await vikunja_settings(db)
    if not saved["url"] or not saved["token"] or not saved["project_id"].isdigit():
        return JustCallStatus(success=False, message="The Vikunja address, API token and project are not all saved")
    try:
        client = VikunjaClient(saved["url"], decrypt_credential(saved["token"]), int(saved["project_id"]))
    except Exception:
        return JustCallStatus(success=False, message="The stored Vikunja token cannot be decrypted. Re-enter it and save.")
    try:
        title = await client.test()
    except VikunjaError as error:
        message = "Vikunja has no project with that number" if error.not_found else str(error)
        return JustCallStatus(success=False, message=message, last_sync=ticket_scheduler.last_sync)
    return JustCallStatus(success=True, message=f'Connected. Tickets go to the Vikunja project "{title}".', last_sync=ticket_scheduler.last_sync)


@router.post("/netbox/test", response_model=NetBoxTestResponse)
async def test_netbox_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Test NetBox connection with current settings."""
    netbox_url = await get_setting(db, "netbox_url", "")
    netbox_token_encrypted = await get_setting(db, "netbox_token", "")

    if not netbox_url:
        return NetBoxTestResponse(success=False, message="NetBox URL not configured")

    if not netbox_token_encrypted:
        return NetBoxTestResponse(success=False, message="NetBox token not configured")

    try:
        netbox_token = decrypt_credential(netbox_token_encrypted)
    except Exception:
        # Fernet InvalidToken: the token was encrypted under a different SECRET_KEY
        return NetBoxTestResponse(
            success=False,
            message="The stored NetBox token cannot be decrypted (SECRET_KEY changed since it was saved). Re-enter the token and save.",
        )

    try:
        client = NetBoxClient(url=netbox_url, token=netbox_token)
    except Exception as e:  # SSRF validation of the saved URL
        return NetBoxTestResponse(success=False, message=str(e))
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
    result = await netbox_scheduler.sync_now()

    return NetBoxFetchResponse(
        success=result.get("success", False),
        message=result.get("message", ""),
        created=result.get("created", 0),
        updated=result.get("updated", 0),
        unchanged=result.get("unchanged", 0),
        total=result.get("total", 0),
    )


class NetBoxDeviceRoleResponse(BaseModel):
    id: int
    name: str
    slug: str
    device_count: int | None = None


class NetBoxRolesResponse(BaseModel):
    success: bool
    message: str = ""
    roles: list[NetBoxDeviceRoleResponse] = []


@router.get("/netbox/roles", response_model=NetBoxRolesResponse)
async def list_netbox_device_roles(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """List device roles defined in NetBox (used to pick the exact role for the Kea match)."""
    netbox_url = await get_setting(db, "netbox_url", "")
    netbox_token_encrypted = await get_setting(db, "netbox_token", "")
    if not netbox_url or not netbox_token_encrypted:
        return NetBoxRolesResponse(success=False, message="NetBox URL or token not configured")

    try:
        client = NetBoxClient(url=netbox_url, token=decrypt_credential(netbox_token_encrypted))
    except Exception as e:  # SSRF validation of the saved URL, or an undecryptable token
        msg = str(e) or "The stored NetBox token cannot be decrypted (SECRET_KEY changed). Re-enter the token and save."
        return NetBoxRolesResponse(success=False, message=msg)
    roles = await client.fetch_device_roles()
    if not roles:
        return NetBoxRolesResponse(success=False, message="No device roles returned by NetBox")
    return NetBoxRolesResponse(
        success=True,
        roles=[NetBoxDeviceRoleResponse(id=r.id, name=r.name, slug=r.slug, device_count=r.device_count) for r in roles],
    )


@router.get("/netbox/prefix-roles", response_model=NetBoxRolesResponse)
async def list_netbox_prefix_roles(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """List IPAM prefix roles defined in NetBox (used to pick the CGNAT prefix role for the Kea leases page)."""
    netbox_url = await get_setting(db, "netbox_url", "")
    netbox_token_encrypted = await get_setting(db, "netbox_token", "")
    if not netbox_url or not netbox_token_encrypted:
        return NetBoxRolesResponse(success=False, message="NetBox URL or token not configured")

    try:
        client = NetBoxClient(url=netbox_url, token=decrypt_credential(netbox_token_encrypted))
    except Exception as e:  # SSRF validation of the saved URL, or an undecryptable token
        msg = str(e) or "The stored NetBox token cannot be decrypted (SECRET_KEY changed). Re-enter the token and save."
        return NetBoxRolesResponse(success=False, message=msg)
    roles = await client.fetch_prefix_roles()
    if not roles:
        return NetBoxRolesResponse(success=False, message="No prefix roles returned by NetBox")
    return NetBoxRolesResponse(
        success=True,
        roles=[NetBoxDeviceRoleResponse(id=r.id, name=r.name, slug=r.slug, device_count=r.device_count) for r in roles],
    )


# ============== Kea DHCP Integration API ==============

class KeaTestResponse(BaseModel):
    success: bool
    message: str
    version: str | None = None


class KeaFetchResponse(BaseModel):
    success: bool
    message: str
    created: int = 0
    updated: int = 0
    unchanged: int = 0
    total: int = 0


@router.post("/kea/test", response_model=KeaTestResponse)
async def test_kea_connection(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Test the Kea Control Agent connection with current settings."""
    kea_url = await get_setting(db, "kea_url", "")
    if not kea_url:
        return KeaTestResponse(success=False, message="Kea Control Agent URL not configured")
    kea_user = await get_setting(db, "kea_username", "")
    kea_pass_enc = await get_setting(db, "kea_password", "")

    try:
        client = KeaClient(
            url=kea_url,
            username=kea_user or None,
            password=decrypt_credential(kea_pass_enc) if kea_pass_enc else None,
        )
    except Exception as e:  # SSRF validation or undecryptable password
        msg = str(e) or "The stored Kea password cannot be decrypted (SECRET_KEY changed). Re-enter the password and save."
        return KeaTestResponse(success=False, message=msg)
    result = await client.test_connection()
    return KeaTestResponse(success=result.success, message=result.message, version=result.version)


@router.post("/kea/fetch", response_model=KeaFetchResponse)
async def fetch_kea_leases(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    """Manually trigger a Kea lease sync."""
    result = await kea_scheduler.sync_now()
    return KeaFetchResponse(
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
    "device", "backup", "enrollment", "settings", "user", "staging", "netbox", "kea", "romon",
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
