import uuid as uuid_pkg
from datetime import datetime
from enum import Enum
from sqlalchemy import String, Integer, DateTime, Boolean, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class UserRole(str, Enum):
    """User roles with hierarchical permissions.

    superuser: Full access - can manage users, devices, and all settings
    admin: Can manage devices but not users
    viewer: Read-only access to devices and data
    """
    SUPERUSER = "superuser"
    ADMIN = "admin"
    VIEWER = "viewer"


# Role hierarchy for permission checks
ROLE_HIERARCHY = {
    UserRole.SUPERUSER: 3,
    UserRole.ADMIN: 2,
    UserRole.VIEWER: 1,
}


def has_permission(user_role: str, required_role: UserRole) -> bool:
    """Check if user role has at least the required permission level."""
    try:
        user_level = ROLE_HIERARCHY.get(UserRole(user_role), 0)
        required_level = ROLE_HIERARCHY.get(required_role, 0)
        return user_level >= required_level
    except ValueError:
        return False


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    uuid: Mapped[uuid_pkg.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, nullable=False, default=uuid_pkg.uuid4
    )

    username: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)

    role: Mapped[str] = mapped_column(String(20), default=UserRole.VIEWER.value)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    # Timestamp when password was last changed - used to invalidate tokens issued before this time
    password_changed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    def has_role(self, required_role: UserRole) -> bool:
        """Check if user has at least the required role level."""
        return has_permission(self.role, required_role)

    @property
    def is_superuser(self) -> bool:
        return self.role == UserRole.SUPERUSER.value

    @property
    def can_manage_users(self) -> bool:
        return self.role == UserRole.SUPERUSER.value

    @property
    def can_manage_devices(self) -> bool:
        return self.role in (UserRole.SUPERUSER.value, UserRole.ADMIN.value)

    @property
    def can_view(self) -> bool:
        return True  # All authenticated users can view
