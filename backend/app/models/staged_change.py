import uuid as uuid_pkg
from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy import String, Integer, DateTime, Text, func, ForeignKey
from sqlalchemy.dialects.postgresql import UUID, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.device import Device
    from app.models.user import User


class StagedChangeStatus(str, Enum):
    """Status of a staged change."""
    PENDING = "pending"      # Awaiting review
    APPROVED = "approved"    # Approved, ready to execute
    REJECTED = "rejected"    # Rejected by reviewer
    EXECUTED = "executed"    # Successfully applied
    FAILED = "failed"        # Execution failed


class StagedChangeAction(str, Enum):
    """Actions that can be staged."""
    ADD = "add"
    SET = "set"
    REMOVE = "remove"
    ENABLE = "enable"
    DISABLE = "disable"


class StagedChange(Base):
    """Staged configuration changes awaiting approval."""
    __tablename__ = "staged_changes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    uuid: Mapped[uuid_pkg.UUID] = mapped_column(
        UUID(as_uuid=True), unique=True, nullable=False, default=uuid_pkg.uuid4
    )

    # Context
    device_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )
    created_by_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    # Change definition (matches ResourceAction)
    resource: Mapped[str] = mapped_column(String(200), nullable=False)  # "/interface/vlan"
    action: Mapped[str] = mapped_column(String(20), nullable=False)  # add, set, remove, etc.
    resource_item_id: Mapped[str | None] = mapped_column(String(50), nullable=True)  # RouterOS .id
    data: Mapped[dict | None] = mapped_column(JSONB, nullable=True)  # Data for add/set

    # For conflict detection
    original_state: Mapped[dict | None] = mapped_column(JSONB, nullable=True)  # Snapshot at staging time

    # Status tracking
    status: Mapped[str] = mapped_column(String(20), nullable=False, default=StagedChangeStatus.PENDING.value)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=0)  # Lower = first

    # Approval info
    reviewed_by_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    review_comment: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Execution info
    executed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    execution_result: Mapped[dict | None] = mapped_column(JSONB, nullable=True)

    # Human-readable description
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    # Relationships
    device: Mapped["Device"] = relationship(back_populates="staged_changes")
    created_by: Mapped["User | None"] = relationship(foreign_keys=[created_by_id])
    reviewed_by: Mapped["User | None"] = relationship(foreign_keys=[reviewed_by_id])

    @property
    def is_pending(self) -> bool:
        return self.status == StagedChangeStatus.PENDING.value

    @property
    def is_approved(self) -> bool:
        return self.status == StagedChangeStatus.APPROVED.value

    @property
    def can_be_executed(self) -> bool:
        return self.status == StagedChangeStatus.APPROVED.value
