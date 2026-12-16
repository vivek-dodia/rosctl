"""calls.transcript_checked_at: when JustCall AI was last asked for the call's transcript

Revision ID: 041
Revises: 040
Create Date: 2026-12-16

"""
from alembic import op
import sqlalchemy as sa

revision = "041"
down_revision = "040"


def upgrade() -> None:
    op.add_column("calls", sa.Column("transcript_checked_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("calls", "transcript_checked_at")
