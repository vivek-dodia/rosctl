"""Add staged_changes table and staging columns to devices

Revision ID: 010
Revises: 009
Create Date: 2026-01-21 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB


# revision identifiers, used by Alembic.
revision: str = '010'
down_revision: Union[str, None] = '009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add staging columns to devices table
    op.add_column('devices', sa.Column('staging_enabled', sa.Boolean(), nullable=False, server_default='false'))
    op.add_column('devices', sa.Column('staging_require_different_approver', sa.Boolean(), nullable=False, server_default='false'))

    # Create staged_changes table
    op.create_table(
        'staged_changes',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('uuid', UUID(as_uuid=True), nullable=False, server_default=sa.text('gen_random_uuid()')),

        # Context
        sa.Column('device_id', sa.Integer(), nullable=False),
        sa.Column('created_by_id', sa.Integer(), nullable=True),

        # Change definition (matches ResourceAction)
        sa.Column('resource', sa.String(200), nullable=False),  # "/interface/vlan"
        sa.Column('action', sa.String(20), nullable=False),  # add, set, remove, enable, disable
        sa.Column('resource_item_id', sa.String(50), nullable=True),  # RouterOS .id for set/remove
        sa.Column('data', JSONB(), nullable=True),  # Data for add/set operations

        # For conflict detection
        sa.Column('original_state', JSONB(), nullable=True),  # Snapshot at staging time

        # Status tracking
        sa.Column('status', sa.String(20), nullable=False, server_default='pending'),
        sa.Column('priority', sa.Integer(), nullable=False, server_default='0'),  # Ordering (lower = first)

        # Approval info
        sa.Column('reviewed_by_id', sa.Integer(), nullable=True),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('review_comment', sa.Text(), nullable=True),

        # Execution info
        sa.Column('executed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('execution_result', JSONB(), nullable=True),

        # Human-readable description
        sa.Column('description', sa.Text(), nullable=True),

        # Timestamps
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),

        # Constraints
        sa.ForeignKeyConstraint(['device_id'], ['devices.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['reviewed_by_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('uuid')
    )

    # Create indexes for efficient queries
    op.create_index('ix_staged_changes_device_status', 'staged_changes', ['device_id', 'status'])
    op.create_index('ix_staged_changes_device_priority', 'staged_changes', ['device_id', 'priority'])
    op.create_index('ix_staged_changes_created_at', 'staged_changes', [sa.text('created_at DESC')])


def downgrade() -> None:
    # Drop indexes
    op.drop_index('ix_staged_changes_created_at', table_name='staged_changes')
    op.drop_index('ix_staged_changes_device_priority', table_name='staged_changes')
    op.drop_index('ix_staged_changes_device_status', table_name='staged_changes')

    # Drop table
    op.drop_table('staged_changes')

    # Remove columns from devices
    op.drop_column('devices', 'staging_require_different_approver')
    op.drop_column('devices', 'staging_enabled')
