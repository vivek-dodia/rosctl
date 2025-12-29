"""
Settings API - manages system-wide configuration.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models import SystemSettings, User
from app.api.deps import get_current_user, require_admin
from app.core.security import encrypt_credential, decrypt_credential

router = APIRouter()


# Default settings
DEFAULT_SETTINGS = {
    "mqtt_public_host": "",
    "mqtt_public_port": "1883",
    "github_enabled": "false",
    "github_token": "",
    "github_repo": "",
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


class SettingsUpdate(BaseModel):
    mqtt_public_host: str | None = None
    mqtt_public_port: str | None = None
    github_enabled: bool | None = None
    github_token: str | None = None
    github_repo: str | None = None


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
):
    """Get public settings (no auth required for script generation)."""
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

    return SettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
        github_enabled=github_enabled == "true",
        github_repo=github_repo,
        github_token_set=bool(github_token),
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

    await db.commit()

    # Return updated settings
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])
    github_enabled = await get_setting(db, "github_enabled", DEFAULT_SETTINGS["github_enabled"])
    github_token = await get_setting(db, "github_token", DEFAULT_SETTINGS["github_token"])
    github_repo = await get_setting(db, "github_repo", DEFAULT_SETTINGS["github_repo"])

    return SettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
        github_enabled=github_enabled == "true",
        github_repo=github_repo,
        github_token_set=bool(github_token),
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
