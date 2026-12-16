"""calls.callback_done_at: a missed call someone dealt with another way (text, in person)

Revision ID: 042
Revises: 041
Create Date: 2026-12-16

"""
from alembic import op
import sqlalchemy as sa

revision = "042"
down_revision = "041"


def upgrade() -> None:
    op.add_column("calls", sa.Column("callback_done_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("calls", "callback_done_at")
