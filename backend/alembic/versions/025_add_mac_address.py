"""Add mac_address to devices and pending_devices (Kea DHCP import key)

Revision ID: 025
Revises: 024
Create Date: 2026-11-08

"""
from alembic import op
import sqlalchemy as sa

revision = "025"
down_revision = "024"


def upgrade() -> None:
    op.add_column("devices", sa.Column("mac_address", sa.String(17), nullable=True))
    op.create_index("ix_devices_mac_address", "devices", ["mac_address"])
    op.add_column("pending_devices", sa.Column("mac_address", sa.String(17), nullable=True))
    op.create_index("ix_pending_devices_mac_address", "pending_devices", ["mac_address"])


def downgrade() -> None:
    op.drop_index("ix_pending_devices_mac_address", table_name="pending_devices")
    op.drop_column("pending_devices", "mac_address")
    op.drop_index("ix_devices_mac_address", table_name="devices")
    op.drop_column("devices", "mac_address")
