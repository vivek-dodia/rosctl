"""calls.noted_account: the account a call's notes name when rosctl has no unit for it

Revision ID: 039
Revises: 038
Create Date: 2026-12-14

"""
from alembic import op
import sqlalchemy as sa

revision = "039"
down_revision = "038"


def upgrade() -> None:
    op.add_column("calls", sa.Column("noted_account", sa.String(100), nullable=True))
    op.create_index("ix_calls_noted_account", "calls", ["noted_account"])


def downgrade() -> None:
    op.drop_index("ix_calls_noted_account", table_name="calls")
    op.drop_column("calls", "noted_account")
