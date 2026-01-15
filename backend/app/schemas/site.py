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
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class SiteListResponse(BaseModel):
    sites: list[SiteResponse]
    total: int
