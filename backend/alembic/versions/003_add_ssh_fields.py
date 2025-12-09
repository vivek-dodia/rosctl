"""Add SSH fields for terminal

Revision ID: 003
Revises: 002
Create Date: 2025-01-01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '003'
down_revision: Union[str, None] = '002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add SSH fields to devices table
    op.add_column('devices', sa.Column('ssh_port', sa.Integer(), nullable=False, server_default='22'))
    op.add_column('devices', sa.Column('ssh_user', sa.String(length=100), nullable=True))
    op.add_column('devices', sa.Column('ssh_password', sa.String(length=255), nullable=True))


def downgrade() -> None:
    # Remove SSH fields
    op.drop_column('devices', 'ssh_password')
    op.drop_column('devices', 'ssh_user')
    op.drop_column('devices', 'ssh_port')
