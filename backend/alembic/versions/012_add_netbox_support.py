"""Add NetBox support fields to pending_devices table

Revision ID: 012
Revises: 011
Create Date: 2026-01-22 14:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '012'
down_revision: Union[str, None] = '011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add source field to distinguish agent vs netbox devices
    op.add_column('pending_devices', sa.Column('source', sa.String(20), nullable=False, server_default='agent'))

    # Add NetBox-specific fields
    op.add_column('pending_devices', sa.Column('netbox_id', sa.Integer(), nullable=True))
    op.add_column('pending_devices', sa.Column('netbox_url', sa.String(500), nullable=True))
    op.add_column('pending_devices', sa.Column('ip_address', sa.String(45), nullable=True))
    op.add_column('pending_devices', sa.Column('platform', sa.String(100), nullable=True))
    op.add_column('pending_devices', sa.Column('netbox_site_name', sa.String(255), nullable=True))
    op.add_column('pending_devices', sa.Column('netbox_location', sa.String(255), nullable=True))

    # Create unique index on netbox_id for deduplication
    op.create_index('ix_pending_devices_netbox_id', 'pending_devices', ['netbox_id'], unique=True)


def downgrade() -> None:
    op.drop_index('ix_pending_devices_netbox_id', table_name='pending_devices')
    op.drop_column('pending_devices', 'netbox_location')
    op.drop_column('pending_devices', 'netbox_site_name')
    op.drop_column('pending_devices', 'platform')
    op.drop_column('pending_devices', 'ip_address')
    op.drop_column('pending_devices', 'netbox_url')
    op.drop_column('pending_devices', 'netbox_id')
    op.drop_column('pending_devices', 'source')
