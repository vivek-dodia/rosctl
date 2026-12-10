"""kea_relay_labels: operator-given names for DHCP relays rosctl does not manage

Revision ID: 035
Revises: 034
Create Date: 2026-12-10

"""
from alembic import op
import sqlalchemy as sa

revision = "035"
down_revision = "034"


def upgrade() -> None:
    op.create_table(
        "kea_relay_labels",
        sa.Column("remote_id", sa.String(255), primary_key=True),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("kea_relay_labels")
