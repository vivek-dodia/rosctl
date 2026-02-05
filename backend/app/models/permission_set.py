import uuid as uuid_pkg
from datetime import datetime
from sqlalchemy import String, Integer, DateTime, Text, func
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class PermissionSet(Base):
    """Permission set model for granular permission control.

    Permission sets define which write operations users can perform.
    Superusers bypass all permission checks.
    Users without a permission set use role defaults:
    - Admin: All write permissions
    - Viewer: No write permissions
    """
    __tablename__ = "permission_sets"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    uuid: Mapped[uuid_pkg.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, nullable=False, default=uuid_pkg.uuid4
    )

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # JSON array of action permissions, e.g. ["vlans:write", "terminal", "backup:create"]
    actions: Mapped[list] = mapped_column(JSONB, nullable=False, default=list)

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationship to users with this permission set
    users: Mapped[list["User"]] = relationship(
        "User", back_populates="permission_set", lazy="selectin"
    )

    def has_action(self, action: str) -> bool:
        """Check if this permission set includes the specified action."""
        return action in self.actions
