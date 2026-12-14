"""units and unit_contacts: the units of a site (from NetBox tenants) and the people at them

Revision ID: 037
Revises: 036
Create Date: 2026-12-14

"""
from alembic import op
import sqlalchemy as sa

revision = "037"
down_revision = "036"


def upgrade() -> None:
    op.create_table(
        "units",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("netbox_tenant_id", sa.Integer(), nullable=False, unique=True),
        sa.Column("site_id", sa.Integer(), sa.ForeignKey("sites.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("unit", sa.String(100), nullable=False),
        sa.Column("description", sa.String(255), nullable=True),
        sa.Column("group_name", sa.String(100), nullable=False, server_default=""),
        sa.Column("building_code", sa.String(50), nullable=False, server_default=""),
        sa.Column("building_name", sa.String(255), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_units_site", "units", ["site_id", "building_code"])
    op.create_table(
        "unit_contacts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("unit_id", sa.Integer(), sa.ForeignKey("units.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(150), nullable=True),
        sa.Column("phone", sa.String(20), nullable=True),
        sa.Column("email", sa.String(255), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("source", sa.String(16), nullable=False, server_default="manual"),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_unit_contacts_phone", "unit_contacts", ["phone"])
    op.create_index("ix_unit_contacts_unit", "unit_contacts", ["unit_id"])


def downgrade() -> None:
    op.drop_table("unit_contacts")
    op.drop_index("ix_units_site", table_name="units")
    op.drop_table("units")
