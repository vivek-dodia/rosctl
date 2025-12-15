"""Add agent support

Revision ID: 004_add_agent_support
Revises: 003_add_ssh_fields
Create Date: 2025-01-15 10:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = '004_add_agent_support'
down_revision: Union[str, None] = '003_add_ssh_fields'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add new columns to devices table
    op.add_column('devices', sa.Column('connection_mode', sa.String(20), server_default='direct', nullable=False))
    op.add_column('devices', sa.Column('device_token', sa.String(64), nullable=True))
    op.add_column('devices', sa.Column('mqtt_client_id', sa.String(100), nullable=True))
    op.add_column('devices', sa.Column('org_id', sa.String(50), server_default='default', nullable=False))
    op.add_column('devices', sa.Column('adopted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('devices', sa.Column('agent_metrics', postgresql.JSON(), nullable=True))

    # Make host and api_user nullable for agent mode
    op.alter_column('devices', 'host', existing_type=sa.String(255), nullable=True)
    op.alter_column('devices', 'api_user', existing_type=sa.String(100), nullable=True)

    # Add unique constraint on device_token
    op.create_unique_constraint('uq_devices_device_token', 'devices', ['device_token'])

    # Create pending_devices table
    op.create_table(
        'pending_devices',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('serial', sa.String(100), nullable=False),
        sa.Column('enrollment_key', sa.String(64), nullable=False),
        sa.Column('org_id', sa.String(50), server_default='default', nullable=False),
        sa.Column('board', sa.String(100), nullable=True),
        sa.Column('version', sa.String(50), nullable=True),
        sa.Column('identity', sa.String(255), nullable=True),
        sa.Column('architecture', sa.String(20), nullable=True),
        sa.Column('payload', postgresql.JSON(), nullable=True),
        sa.Column('first_seen', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('last_seen', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('serial')
    )

    # Create enrollment_keys table
    op.create_table(
        'enrollment_keys',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('key', sa.String(64), nullable=False),
        sa.Column('org_id', sa.String(50), server_default='default', nullable=False),
        sa.Column('description', sa.String(255), nullable=True),
        sa.Column('uses', sa.Integer(), server_default='0', nullable=False),
        sa.Column('max_uses', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('key')
    )


def downgrade() -> None:
    # Drop enrollment_keys table
    op.drop_table('enrollment_keys')

    # Drop pending_devices table
    op.drop_table('pending_devices')

    # Remove unique constraint
    op.drop_constraint('uq_devices_device_token', 'devices', type_='unique')

    # Revert nullable changes
    op.alter_column('devices', 'host', existing_type=sa.String(255), nullable=False)
    op.alter_column('devices', 'api_user', existing_type=sa.String(100), nullable=False)

    # Remove new columns from devices
    op.drop_column('devices', 'agent_metrics')
    op.drop_column('devices', 'adopted_at')
    op.drop_column('devices', 'org_id')
    op.drop_column('devices', 'mqtt_client_id')
    op.drop_column('devices', 'device_token')
    op.drop_column('devices', 'connection_mode')
