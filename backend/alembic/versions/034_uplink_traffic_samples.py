"""uplink_traffic_samples: uplink throughput history for switches and routers

Revision ID: 034
Revises: 033
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "034"
down_revision = "033"


def upgrade() -> None:
    op.create_table(
        "uplink_traffic_samples",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sampled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("interface", sa.String(64), nullable=False),
        sa.Column("rx_counter", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("tx_counter", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("rx_bps", sa.BigInteger(), nullable=True),
        sa.Column("tx_bps", sa.BigInteger(), nullable=True),
        sa.Column("seconds", sa.Integer(), nullable=True),
    )
    op.create_index("ix_uplink_traffic_device_time", "uplink_traffic_samples", ["device_id", "sampled_at"])


def downgrade() -> None:
    op.drop_index("ix_uplink_traffic_device_time", table_name="uplink_traffic_samples")
    op.drop_table("uplink_traffic_samples")
