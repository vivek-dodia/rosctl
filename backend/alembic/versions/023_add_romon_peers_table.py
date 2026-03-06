"""Add romon_peers table

Revision ID: 023
Revises: 022
Create Date: 2026-03-06

"""
from alembic import op
import sqlalchemy as sa

revision = "023"
down_revision = "022"


def upgrade() -> None:
    op.create_table(
        "romon_peers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("device_id", sa.Integer(), nullable=False),
        sa.Column("address", sa.String(17), nullable=False),
        sa.Column("cost", sa.Integer(), nullable=True),
        sa.Column("hops", sa.Integer(), nullable=True),
        sa.Column("path", sa.String(255), nullable=True),
        sa.Column("l2mtu", sa.Integer(), nullable=True),
        sa.Column("identity", sa.String(255), nullable=True),
        sa.Column("version", sa.String(50), nullable=True),
        sa.Column("board", sa.String(255), nullable=True),
        sa.Column("uptime", sa.String(100), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("linked_device_id", sa.Integer(), nullable=True),
        sa.Column(
            "discovered_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["device_id"], ["devices.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["linked_device_id"], ["devices.id"], ondelete="SET NULL"
        ),
    )
    op.create_index("ix_romon_peers_device_id", "romon_peers", ["device_id"])
    op.create_index(
        "ix_romon_peers_device_address",
        "romon_peers",
        ["device_id", "address"],
        unique=True,
    )


def downgrade() -> None:
    op.drop_index("ix_romon_peers_device_address", table_name="romon_peers")
    op.drop_index("ix_romon_peers_device_id", table_name="romon_peers")
    op.drop_table("romon_peers")
