"""Add kea_prefixes: per-prefix DHCP lease usage snapshot (NetBox CGNAT prefixes × Kea leases)

Revision ID: 026
Revises: 025
Create Date: 2026-11-08

"""
from alembic import op
import sqlalchemy as sa

revision = "026"
down_revision = "025"


def upgrade() -> None:
    op.create_table(
        "kea_prefixes",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("netbox_prefix_id", sa.Integer(), nullable=False),
        sa.Column("prefix", sa.String(64), nullable=False),
        sa.Column("site_name", sa.String(255), nullable=True),
        sa.Column("site_id", sa.Integer(), nullable=True),
        sa.Column("role_slug", sa.String(100), nullable=True),
        sa.Column("status", sa.String(50), nullable=True),
        sa.Column("description", sa.String(500), nullable=True),
        sa.Column("total_addresses", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("active_leases", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("mikrotik_leases", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["site_id"], ["sites.id"], ondelete="SET NULL"),
    )
    op.create_index("ix_kea_prefixes_netbox_prefix_id", "kea_prefixes", ["netbox_prefix_id"], unique=True)
    op.create_index("ix_kea_prefixes_site_name", "kea_prefixes", ["site_name"])


def downgrade() -> None:
    op.drop_index("ix_kea_prefixes_site_name", table_name="kea_prefixes")
    op.drop_index("ix_kea_prefixes_netbox_prefix_id", table_name="kea_prefixes")
    op.drop_table("kea_prefixes")
