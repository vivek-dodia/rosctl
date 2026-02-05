from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field, field_validator

from app.core.permissions import is_valid_action


class PermissionSetBase(BaseModel):
    """Base schema for permission sets."""
    name: str = Field(..., min_length=1, max_length=100)
    description: str | None = None


class PermissionSetCreate(PermissionSetBase):
    """Schema for creating a permission set."""
    actions: list[str] = Field(default_factory=list)

    @field_validator('actions')
    @classmethod
    def validate_actions(cls, v: list[str]) -> list[str]:
        """Validate that all actions are valid permission actions."""
        invalid = [a for a in v if not is_valid_action(a)]
        if invalid:
            raise ValueError(f"Invalid actions: {', '.join(invalid)}")
        # Remove duplicates while preserving order
        return list(dict.fromkeys(v))


class PermissionSetUpdate(BaseModel):
    """Schema for updating a permission set."""
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    actions: list[str] | None = None

    @field_validator('actions')
    @classmethod
    def validate_actions(cls, v: list[str] | None) -> list[str] | None:
        """Validate that all actions are valid permission actions."""
        if v is None:
            return v
        invalid = [a for a in v if not is_valid_action(a)]
        if invalid:
            raise ValueError(f"Invalid actions: {', '.join(invalid)}")
        # Remove duplicates while preserving order
        return list(dict.fromkeys(v))


class PermissionSetResponse(PermissionSetBase):
    """Schema for permission set response."""
    id: int
    uuid: UUID
    actions: list[str]
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class PermissionSetListResponse(BaseModel):
    """Schema for list of permission sets."""
    permission_sets: list[PermissionSetResponse]
    total: int


class PermissionSetBrief(BaseModel):
    """Brief permission set info for embedding in other responses."""
    id: int
    uuid: UUID
    name: str

    model_config = {"from_attributes": True}


class AvailableActionsResponse(BaseModel):
    """Response schema for available actions endpoint."""
    actions: dict[str, str]  # action: description
    categories: dict[str, list[str]]  # category: [actions]
