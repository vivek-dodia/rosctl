from datetime import datetime
from enum import Enum
from uuid import UUID
from pydantic import BaseModel, Field

# Applies to new and changed passwords only; login does not enforce it, so existing
# shorter passwords keep working until they are next changed.
MIN_PASSWORD_LENGTH = 8


class UserRoleEnum(str, Enum):
    """User roles matching backend UserRole."""
    SUPERUSER = "superuser"
    ADMIN = "admin"
    VIEWER = "viewer"


class UserBase(BaseModel):
    username: str = Field(..., min_length=3, max_length=100)
    email: str | None = None


class UserCreate(UserBase):
    password: str = Field(..., min_length=MIN_PASSWORD_LENGTH)
    role: UserRoleEnum = UserRoleEnum.VIEWER


class UserCreateByAdmin(UserBase):
    """Schema for admin creating users - allows setting role."""
    password: str = Field(..., min_length=MIN_PASSWORD_LENGTH)
    role: UserRoleEnum = UserRoleEnum.VIEWER


class UserUpdate(BaseModel):
    username: str | None = Field(default=None, min_length=3, max_length=100)
    email: str | None = None
    password: str | None = Field(default=None, min_length=MIN_PASSWORD_LENGTH)
    role: UserRoleEnum | None = None
    is_active: bool | None = None
    permission_set_id: int | None = None  # Set to 0 or explicit None to clear


class PermissionSetBrief(BaseModel):
    """Brief permission set info for embedding in user responses."""
    id: int
    uuid: UUID
    name: str

    model_config = {"from_attributes": True}


class UserResponse(UserBase):
    id: int
    uuid: UUID
    role: str
    is_active: bool
    permission_set_id: int | None = None
    permission_set: PermissionSetBrief | None = None
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class UserListResponse(BaseModel):
    users: list[UserResponse]
    total: int


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TokenData(BaseModel):
    user_id: int | None = None
    username: str | None = None


class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class CurrentUserResponse(UserResponse):
    """Response for /me endpoint with additional permission flags."""
    can_manage_users: bool
    can_manage_devices: bool
    effective_actions: list[str] | None = None  # None means all actions (superuser/admin default)
