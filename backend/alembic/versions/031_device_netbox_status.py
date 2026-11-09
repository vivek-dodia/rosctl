"""devices.netbox_status: the device's lifecycle status in NetBox, refreshed on every sync

Revision ID: 031
Revises: 030
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "031"
down_revision = "030"


def upgrade() -> None:
    op.add_column("devices", sa.Column("netbox_status", sa.String(30), nullable=True))


def downgrade() -> None:
    op.drop_column("devices", "netbox_status")
