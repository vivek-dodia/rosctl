"""Support tickets: rosctl's side of a task stored in Vikunja."""
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Ticket(Base):
    """
    One ticket. The text of it (title, details, comments) and whether it is open live in Vikunja;
    `title`, `done`, `priority` and the dates are a copy kept so tickets can be listed and
    searched here, refreshed on every change and by the sync. What Vikunja knows nothing about
    is only here: the unit, the caller, and which rosctl user is working on it.
    """
    __tablename__ = "tickets"
    __table_args__ = (
        Index("ix_tickets_unit", "unit_id"),
        Index("ix_tickets_assignee", "assignee_id"),
        Index("ix_tickets_done", "done"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    vikunja_task_id: Mapped[int] = mapped_column(Integer, nullable=False, unique=True)
    identifier: Mapped[str] = mapped_column(String(32), nullable=False)              # "TKT-12"
    title: Mapped[str] = mapped_column(String(250), nullable=False)
    done: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=2, server_default="2")   # 1 low .. 4 urgent
    unit_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("units.id", ondelete="SET NULL"), nullable=True)
    contact_number: Mapped[str | None] = mapped_column(String(20), nullable=True)    # normalised digits
    contact_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    assignee_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_by_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    opened_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
