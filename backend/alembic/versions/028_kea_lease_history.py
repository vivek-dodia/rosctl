"""Kea lease history: pool sizes from Kea, per-prefix usage samples, lease table

Revision ID: 028
Revises: 027
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "028"
down_revision = "027"


def upgrade() -> None:
    # Pool size and statistics straight from Kea for the matching subnet (by CIDR)
    op.add_column("kea_prefixes", sa.Column("kea_subnet_id", sa.Integer(), nullable=True))
    op.add_column("kea_prefixes", sa.Column("pool_size", sa.Integer(), nullable=True))
    op.add_column("kea_prefixes", sa.Column("assigned_addresses", sa.Integer(), nullable=True))
    op.add_column("kea_prefixes", sa.Column("declined_addresses", sa.Integer(), nullable=True))

    op.create_table(
        "kea_prefix_samples",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("prefix_id", sa.Integer(), sa.ForeignKey("kea_prefixes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sampled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("active_leases", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("mikrotik_leases", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("assigned_addresses", sa.Integer(), nullable=True),
        sa.Column("pool_size", sa.Integer(), nullable=True),
    )
    op.create_index("ix_kea_prefix_samples_sampled_at", "kea_prefix_samples", ["sampled_at"])
    op.create_index("ix_kea_prefix_samples_prefix_time", "kea_prefix_samples", ["prefix_id", "sampled_at"])

    op.create_table(
        "kea_leases",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("mac", sa.String(17), nullable=False),
        sa.Column("ip_address", sa.String(45), nullable=False),
        sa.Column("hostname", sa.String(255), nullable=True),
        sa.Column("kea_subnet_id", sa.Integer(), nullable=True),
        sa.Column("prefix_id", sa.Integer(), sa.ForeignKey("kea_prefixes.id", ondelete="SET NULL"), nullable=True),
        sa.Column("vendor", sa.String(255), nullable=True),
        sa.Column("vendor_class", sa.String(20), nullable=False, server_default="unknown"),
        sa.Column("state", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("cltt", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("first_seen", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_seen", sa.DateTime(timezone=True), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="SET NULL"), nullable=True),
        sa.UniqueConstraint("mac", "ip_address", name="uq_kea_leases_mac_ip"),
    )
    op.create_index("ix_kea_leases_mac", "kea_leases", ["mac"])
    op.create_index("ix_kea_leases_vendor_class", "kea_leases", ["vendor_class"])
    op.create_index("ix_kea_leases_last_seen", "kea_leases", ["last_seen"])
    op.create_index("ix_kea_leases_active", "kea_leases", ["active"])
    op.create_index("ix_kea_leases_prefix_active", "kea_leases", ["prefix_id", "active"])


def downgrade() -> None:
    op.drop_table("kea_leases")
    op.drop_table("kea_prefix_samples")
    op.drop_column("kea_prefixes", "declined_addresses")
    op.drop_column("kea_prefixes", "assigned_addresses")
    op.drop_column("kea_prefixes", "pool_size")
    op.drop_column("kea_prefixes", "kea_subnet_id")
