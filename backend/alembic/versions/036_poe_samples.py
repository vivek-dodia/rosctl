"""poe_samples: PoE power and port state history for switches

Revision ID: 036
Revises: 035
Create Date: 2026-12-10

"""
from alembic import op
import sqlalchemy as sa

revision = "036"
down_revision = "035"


def upgrade() -> None:
    op.create_table(
        "poe_samples",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sampled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("watts", sa.Float(), nullable=False, server_default="0"),
        sa.Column("ports", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ports_powered", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ports_fault", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index("ix_poe_samples_device_time", "poe_samples", ["device_id", "sampled_at"])


def downgrade() -> None:
    op.drop_index("ix_poe_samples_device_time", table_name="poe_samples")
    op.drop_table("poe_samples")
