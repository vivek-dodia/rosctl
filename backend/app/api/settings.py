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

router = APIRouter()


# Default settings
DEFAULT_SETTINGS = {
    "mqtt_public_host": "",
    "mqtt_public_port": "1883",
}


class PublicSettingsResponse(BaseModel):
    mqtt_public_host: str
    mqtt_public_port: str


class SettingsUpdate(BaseModel):
    mqtt_public_host: str | None = None
    mqtt_public_port: str | None = None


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


@router.get("", response_model=PublicSettingsResponse)
async def get_settings(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Get all settings (requires auth)."""
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])

    return PublicSettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
    )


@router.put("", response_model=PublicSettingsResponse)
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

    await db.commit()

    # Return updated settings
    mqtt_host = await get_setting(db, "mqtt_public_host", DEFAULT_SETTINGS["mqtt_public_host"])
    mqtt_port = await get_setting(db, "mqtt_public_port", DEFAULT_SETTINGS["mqtt_public_port"])

    return PublicSettingsResponse(
        mqtt_public_host=mqtt_host,
        mqtt_public_port=mqtt_port,
    )
