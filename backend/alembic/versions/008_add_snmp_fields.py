"""Add SNMP monitoring fields

Revision ID: 008
Revises: 007
Create Date: 2026-01-16 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '008'
down_revision: Union[str, None] = '007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add SNMP monitoring fields to devices table
    op.add_column('devices', sa.Column('snmp_enabled', sa.Boolean(), nullable=False, server_default='false'))
    op.add_column('devices', sa.Column('snmp_use_custom', sa.Boolean(), nullable=False, server_default='false'))
    op.add_column('devices', sa.Column('snmp_version', sa.String(5), nullable=True))
    op.add_column('devices', sa.Column('snmp_community', sa.String(255), nullable=True))
    op.add_column('devices', sa.Column('snmp_port', sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column('devices', 'snmp_port')
    op.drop_column('devices', 'snmp_community')
    op.drop_column('devices', 'snmp_version')
    op.drop_column('devices', 'snmp_use_custom')
    op.drop_column('devices', 'snmp_enabled')
