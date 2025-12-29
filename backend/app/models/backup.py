from datetime import datetime
from typing import Optional, TYPE_CHECKING

from sqlalchemy import String, Integer, DateTime, Text, Boolean, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.device import Device


class DeviceBackup(Base):
    """Configuration backups for devices."""
    __tablename__ = "device_backups"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    device_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("devices.id", ondelete="CASCADE"), nullable=False
    )

    # Backup content
    config: Mapped[str] = mapped_column(Text, nullable=False)  # Full /export output
    version: Mapped[str] = mapped_column(String(50), nullable=False)  # RouterOS version
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)

    # Git sync status
    git_pushed: Mapped[bool] = mapped_column(Boolean, default=False)
    git_commit_sha: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)

    # Timestamps
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    # Relationship
    device: Mapped["Device"] = relationship(back_populates="backups")
