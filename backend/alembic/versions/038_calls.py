"""calls: phone calls copied from JustCall and the unit each was with

Revision ID: 038
Revises: 037
Create Date: 2026-12-14

"""
from alembic import op
import sqlalchemy as sa

revision = "038"
down_revision = "037"


def upgrade() -> None:
    op.create_table(
        "calls",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("justcall_id", sa.BigInteger(), nullable=False, unique=True),
        sa.Column("call_sid", sa.String(64), nullable=True),
        sa.Column("direction", sa.String(16), nullable=False),
        sa.Column("call_type", sa.String(32), nullable=False),
        sa.Column("contact_number", sa.String(20), nullable=True),
        sa.Column("contact_name", sa.String(150), nullable=True),
        sa.Column("justcall_number", sa.String(20), nullable=True),
        sa.Column("line_name", sa.String(100), nullable=True),
        sa.Column("agent_name", sa.String(150), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("talk_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("disposition", sa.String(255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("recording_url", sa.String(1000), nullable=True),
        sa.Column("voicemail_text", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("transcript", sa.Text(), nullable=True),
        sa.Column("sentiment", sa.String(32), nullable=True),
        sa.Column("unit_id", sa.Integer(), sa.ForeignKey("units.id", ondelete="SET NULL"), nullable=True),
        sa.Column("suggested_unit_id", sa.Integer(), sa.ForeignKey("units.id", ondelete="SET NULL"), nullable=True),
        sa.Column("match_source", sa.String(16), nullable=True),
        sa.Column("ignored", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_calls_started", "calls", ["started_at"])
    op.create_index("ix_calls_number", "calls", ["contact_number"])
    op.create_index("ix_calls_unit", "calls", ["unit_id"])


def downgrade() -> None:
    op.drop_table("calls")
