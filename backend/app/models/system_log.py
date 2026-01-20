"""System log model for internal logging."""
from datetime import datetime

from sqlalchemy import String, Integer, DateTime, Text, ForeignKey, func, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class SystemLog(Base):
    """System logs for tracking internal events, errors, and health checks."""
    __tablename__ = "system_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    level: Mapped[str] = mapped_column(String(20), nullable=False)  # debug, info, warning, error, critical
    category: Mapped[str] = mapped_column(String(50), nullable=False)  # health_check, connection, command, agent, auth
    message: Mapped[str] = mapped_column(Text, nullable=False)  # Human-readable message
    details: Mapped[dict | None] = mapped_column(JSONB, nullable=True)  # Structured data (device_id, host, error trace, etc.)
    device_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("devices.id", ondelete="SET NULL"), nullable=True
    )
    user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    # Indexes for efficient queries
    __table_args__ = (
        Index("ix_system_logs_created_at", created_at.desc()),
        Index("ix_system_logs_level_created_at", level, created_at.desc()),
        Index("ix_system_logs_device_id_created_at", device_id, created_at.desc()),
        Index("ix_system_logs_category_created_at", category, created_at.desc()),
    )
