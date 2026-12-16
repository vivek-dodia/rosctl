"""Phone calls copied from JustCall."""
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Index, Integer, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base


class Call(Base):
    """
    One call to or from the support lines. Everything but `unit_id`, `match_source` and `ignored`
    comes from JustCall and is overwritten on each sync (notes, dispositions and AI summaries are
    added to a call after it ends). `unit_id` is who the call was with: set automatically when
    the number belongs to exactly one unit ("auto"), or picked by a person ("manual").
    """
    __tablename__ = "calls"
    __table_args__ = (
        Index("ix_calls_started", "started_at"),
        Index("ix_calls_number", "contact_number"),
        Index("ix_calls_unit", "unit_id"),
        Index("ix_calls_noted_account", "noted_account"),
        Index("ix_calls_ticket", "ticket_id"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    justcall_id: Mapped[int] = mapped_column(BigInteger, nullable=False, unique=True)
    call_sid: Mapped[str | None] = mapped_column(String(64), nullable=True)
    direction: Mapped[str] = mapped_column(String(16), nullable=False)            # incoming | outgoing
    call_type: Mapped[str] = mapped_column(String(32), nullable=False)            # answered, missed, voicemail, abandoned
    contact_number: Mapped[str | None] = mapped_column(String(20), nullable=True)  # normalised digits
    contact_name: Mapped[str | None] = mapped_column(String(150), nullable=True)   # as saved in JustCall
    justcall_number: Mapped[str | None] = mapped_column(String(20), nullable=True)
    line_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    agent_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    talk_seconds: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    disposition: Mapped[str | None] = mapped_column(String(255), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    recording_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    voicemail_text: Mapped[str | None] = mapped_column(Text, nullable=True)
    summary: Mapped[str | None] = mapped_column(Text, nullable=True)               # JustCall AI
    transcript: Mapped[str | None] = mapped_column(Text, nullable=True)            # JustCall AI
    sentiment: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # When JustCall AI was last asked for the transcript (see calls_sync.fetch_transcripts)
    transcript_checked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # A call that did not connect, dealt with another way (a text, in person): off the Call back list
    callback_done_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    unit_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("units.id", ondelete="SET NULL"), nullable=True)
    # The one unit the agent's notes name (see calls_sync.suggest_from_notes); offered, never applied on its own
    suggested_unit_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("units.id", ondelete="SET NULL"), nullable=True)
    # The account the notes name when rosctl has no unit for it ("EssexUnit216"); shows which units are missing
    noted_account: Mapped[str | None] = mapped_column(String(100), nullable=True)
    match_source: Mapped[str | None] = mapped_column(String(16), nullable=True)    # auto | manual | cleared (a person took the unit off: never matched again by itself)
    # The ticket this call is about, when a person opened one from it or added it to one
    ticket_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("tickets.id", ondelete="SET NULL"), nullable=True)
    ignored: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
