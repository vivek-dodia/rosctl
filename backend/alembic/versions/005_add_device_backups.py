"""Add device backups

Revision ID: 005
Revises: 004
Create Date: 2025-01-15 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '005'
down_revision: Union[str, None] = '004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create device_backups table
    op.create_table(
        'device_backups',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('device_id', sa.Integer(), nullable=False),
        sa.Column('config', sa.Text(), nullable=False),
        sa.Column('version', sa.String(50), nullable=False),
        sa.Column('size_bytes', sa.Integer(), nullable=False),
        sa.Column('git_pushed', sa.Boolean(), server_default='false', nullable=False),
        sa.Column('git_commit_sha', sa.String(40), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.ForeignKeyConstraint(['device_id'], ['devices.id'], ondelete='CASCADE')
    )

    # Create index for faster lookups by device
    op.create_index('ix_device_backups_device_id', 'device_backups', ['device_id'])


def downgrade() -> None:
    op.drop_index('ix_device_backups_device_id', 'device_backups')
    op.drop_table('device_backups')
