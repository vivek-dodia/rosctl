"""Add device_role to devices and pending_devices

Revision ID: 018
Revises: 017
Create Date: 2024-02-05

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '018'
down_revision = '017'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('devices', sa.Column('device_role', sa.String(100), nullable=True))
    op.add_column('pending_devices', sa.Column('device_role', sa.String(100), nullable=True))


def downgrade() -> None:
    op.drop_column('pending_devices', 'device_role')
    op.drop_column('devices', 'device_role')
