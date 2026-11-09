"""Add normalized role and role_source to devices

Revision ID: 024
Revises: 023
Create Date: 2026-11-08

"""
from alembic import op
import sqlalchemy as sa

revision = "024"
down_revision = "023"


def upgrade() -> None:
    op.add_column("devices", sa.Column("role", sa.String(20), nullable=True))
    op.add_column("devices", sa.Column("role_source", sa.String(20), nullable=True))
    op.create_index("ix_devices_role", "devices", ["role"])


def downgrade() -> None:
    op.drop_index("ix_devices_role", table_name="devices")
    op.drop_column("devices", "role_source")
    op.drop_column("devices", "role")
