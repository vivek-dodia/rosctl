"""kea_leases: DHCP option 82 (relay agent information) per lease

Revision ID: 029
Revises: 028
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "029"
down_revision = "028"


def upgrade() -> None:
    op.add_column("kea_leases", sa.Column("circuit_id", sa.String(255), nullable=True))
    op.add_column("kea_leases", sa.Column("remote_id", sa.String(255), nullable=True))
    op.add_column("kea_leases", sa.Column("relay_info", sa.String(1024), nullable=True))
    op.create_index("ix_kea_leases_circuit_id", "kea_leases", ["circuit_id"])


def downgrade() -> None:
    op.drop_index("ix_kea_leases_circuit_id", table_name="kea_leases")
    op.drop_column("kea_leases", "relay_info")
    op.drop_column("kea_leases", "remote_id")
    op.drop_column("kea_leases", "circuit_id")
