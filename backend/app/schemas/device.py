from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field


class DeviceBase(BaseModel):
    host: str = Field(..., description="IP address or hostname")
    api_port: int = Field(default=8728, ge=1, le=65535, description="RouterOS API port")
    api_ssl: bool = Field(default=False, description="Use SSL for API connection (port 8729)")
    api_user: str = Field(..., min_length=1, max_length=100, description="API username")
    ssh_port: int = Field(default=22, ge=1, le=65535, description="SSH port for terminal")
    ssh_user: str | None = Field(default=None, max_length=100, description="SSH username (uses API user if not set)")
    name: str | None = Field(default=None, max_length=255)
    tags: list[str] | None = None
    group: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class DeviceCreate(DeviceBase):
    api_password: str | None = Field(default=None, description="API password (will be encrypted)")
    ssh_password: str | None = Field(default=None, description="SSH password (uses API password if not set)")


class DeviceUpdate(BaseModel):
    host: str | None = Field(default=None, max_length=255)
    api_port: int | None = Field(default=None, ge=1, le=65535)
    api_ssl: bool | None = None
    api_user: str | None = Field(default=None, min_length=1, max_length=100)
    api_password: str | None = None
    ssh_port: int | None = Field(default=None, ge=1, le=65535)
    ssh_user: str | None = Field(default=None, max_length=100)
    ssh_password: str | None = None
    name: str | None = Field(default=None, max_length=255)
    tags: list[str] | None = None
    group: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class DeviceResponse(DeviceBase):
    id: int
    uuid: UUID
    identity: str | None = None
    board: str | None = None
    serial: str | None = None
    version: str | None = None
    architecture: str | None = None
    status: str
    last_seen: datetime | None = None
    created_at: datetime
    updated_at: datetime
    terminal_enabled: bool = False

    model_config = {"from_attributes": True}


class DeviceList(BaseModel):
    devices: list[DeviceResponse]
    total: int


class DeviceTestResult(BaseModel):
    success: bool
    message: str
    identity: str | None = None
    version: str | None = None
    board: str | None = None
