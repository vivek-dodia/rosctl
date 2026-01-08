from datetime import datetime
from pydantic import BaseModel, Field


class CredentialSetCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, description="Unique name for credential set")
    username: str = Field(..., min_length=1, max_length=100)
    password: str = Field(..., min_length=1, description="Will be encrypted at rest")
    credential_type: str = Field(default="api", pattern="^(api|ssh)$")
    description: str | None = Field(default=None, max_length=255)


class CredentialSetResponse(BaseModel):
    id: int
    name: str
    username: str
    credential_type: str
    description: str | None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CredentialSetListResponse(BaseModel):
    credentials: list[CredentialSetResponse]
    total: int
