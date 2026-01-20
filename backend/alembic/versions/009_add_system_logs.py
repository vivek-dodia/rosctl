"""Add system_logs table for internal logging

Revision ID: 009
Revises: 008
Create Date: 2026-01-19 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB


# revision identifiers, used by Alembic.
revision: str = '009'
down_revision: Union[str, None] = '008'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create system_logs table
    op.create_table(
        'system_logs',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('level', sa.String(20), nullable=False),
        sa.Column('category', sa.String(50), nullable=False),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('details', JSONB(), nullable=True),
        sa.Column('device_id', sa.Integer(), nullable=True),
        sa.Column('user_id', sa.Integer(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(['device_id'], ['devices.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id')
    )

    # Create indexes for efficient queries
    op.create_index('ix_system_logs_created_at', 'system_logs', [sa.text('created_at DESC')])
    op.create_index('ix_system_logs_level_created_at', 'system_logs', ['level', sa.text('created_at DESC')])
    op.create_index('ix_system_logs_device_id_created_at', 'system_logs', ['device_id', sa.text('created_at DESC')])
    op.create_index('ix_system_logs_category_created_at', 'system_logs', ['category', sa.text('created_at DESC')])

    # Add system_log_retention_days setting
    op.execute("""
        INSERT INTO system_settings (key, value)
        VALUES ('system_log_retention_days', '7')
        ON CONFLICT (key) DO NOTHING
    """)


def downgrade() -> None:
    # Remove setting
    op.execute("DELETE FROM system_settings WHERE key = 'system_log_retention_days'")

    # Drop indexes
    op.drop_index('ix_system_logs_category_created_at', table_name='system_logs')
    op.drop_index('ix_system_logs_device_id_created_at', table_name='system_logs')
    op.drop_index('ix_system_logs_level_created_at', table_name='system_logs')
    op.drop_index('ix_system_logs_created_at', table_name='system_logs')

    # Drop table
    op.drop_table('system_logs')
