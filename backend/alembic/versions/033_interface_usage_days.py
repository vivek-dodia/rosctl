"""interface_usage_days: per-day LTE / WireGuard traffic totals for out-of-band devices

Revision ID: 033
Revises: 032
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "033"
down_revision = "032"


def upgrade() -> None:
    op.create_table(
        "interface_usage_days",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("interface", sa.String(64), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("rx_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("tx_bytes", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("last_rx", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("last_tx", sa.BigInteger(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index(
        "ix_interface_usage_device_iface_day", "interface_usage_days",
        ["device_id", "interface", "day"], unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_interface_usage_device_iface_day", table_name="interface_usage_days")
    op.drop_table("interface_usage_days")
