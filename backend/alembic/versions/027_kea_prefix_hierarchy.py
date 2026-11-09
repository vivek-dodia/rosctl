"""kea_prefixes: mark container/parent prefixes and record the VLAN (carries the facility code)

Revision ID: 027
Revises: 026
Create Date: 2026-11-09

"""
from alembic import op
import sqlalchemy as sa

revision = "027"
down_revision = "026"


def upgrade() -> None:
    op.add_column("kea_prefixes", sa.Column("is_container", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("kea_prefixes", sa.Column("vlan", sa.String(100), nullable=True))


def downgrade() -> None:
    op.drop_column("kea_prefixes", "vlan")
    op.drop_column("kea_prefixes", "is_container")
