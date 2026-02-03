"""Add netbox_id field to devices table for duplicate prevention

Revision ID: 013
Revises: 012
Create Date: 2026-02-03 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '013'
down_revision: Union[str, None] = '012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add netbox_id to devices table to track which NetBox device was adopted
    op.add_column('devices', sa.Column('netbox_id', sa.Integer(), nullable=True))

    # Create unique index to prevent duplicate NetBox imports
    op.create_index('ix_devices_netbox_id', 'devices', ['netbox_id'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_devices_netbox_id', table_name='devices')
    op.drop_column('devices', 'netbox_id')
