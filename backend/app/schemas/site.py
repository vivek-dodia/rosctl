from datetime import datetime
from pydantic import BaseModel, Field


class SiteCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Unique name for site")
    description: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=255)


class SiteUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=255)


class SiteResponse(BaseModel):
    id: int
    name: str
    description: str | None
    location: str | None
    device_count: int = 0
    # The site's router (role "router"), for a quick jump to its Simple view; None when it has none
    router_device_id: int | None = None
    router_device_name: str | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SiteListResponse(BaseModel):
    sites: list[SiteResponse]
    total: int
