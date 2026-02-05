import uuid as uuid_pkg
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING
from sqlalchemy import String, Integer, DateTime, Boolean, ForeignKey, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.permission_set import PermissionSet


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

    # Permission set for granular access control
    permission_set_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("permission_sets.id", ondelete="SET NULL"), nullable=True
    )
    permission_set: Mapped["PermissionSet | None"] = relationship(
        "PermissionSet", back_populates="users", lazy="selectin"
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

    def can_write(self, action: str) -> bool:
        """Check if user has write permission for a specific action.

        Permission checking flow:
        1. Superuser: Always allowed (bypass all checks)
        2. User with permission_set: Check if action in permission_set.actions
        3. User without permission_set:
           - Admin: Allow all (backward compatible)
           - Viewer: Deny all writes

        Args:
            action: The permission action to check (e.g., "vlans:write", "terminal")

        Returns:
            True if the user has permission, False otherwise
        """
        # Superuser bypasses all permission checks
        if self.is_superuser:
            return True

        # If user has a permission set, check against it
        if self.permission_set is not None:
            return self.permission_set.has_action(action)

        # No permission set - use role defaults
        # Admin gets all permissions (backward compatible)
        if self.role == UserRole.ADMIN.value:
            return True

        # Viewer gets no write permissions
        return False

    @property
    def effective_actions(self) -> list[str]:
        """Get the list of actions this user can perform.

        Returns:
            List of action strings, or None if using role defaults
        """
        if self.is_superuser:
            return None  # Superuser has all actions
        if self.permission_set is not None:
            return self.permission_set.actions
        if self.role == UserRole.ADMIN.value:
            return None  # Admin defaults to all actions
        return []  # Viewer has no write actions
