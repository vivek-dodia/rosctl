"""Add sites

Revision ID: 007
Revises: 006
Create Date: 2026-01-08 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '007'
down_revision: Union[str, None] = '006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Create sites table
    op.create_table(
        'sites',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('name', sa.String(100), nullable=False),
        sa.Column('description', sa.String(500), nullable=True),
        sa.Column('location', sa.String(255), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_sites_name', 'sites', ['name'], unique=True)

    # Add site_id foreign key to devices table
    op.add_column('devices', sa.Column('site_id', sa.Integer(), nullable=True))
    op.create_foreign_key(
        'fk_devices_site_id',
        'devices',
        'sites',
        ['site_id'],
        ['id'],
        ondelete='SET NULL'
    )
    op.create_index('ix_devices_site_id', 'devices', ['site_id'])


def downgrade() -> None:
    op.drop_index('ix_devices_site_id', 'devices')
    op.drop_constraint('fk_devices_site_id', 'devices', type_='foreignkey')
    op.drop_column('devices', 'site_id')
    op.drop_index('ix_sites_name', 'sites')
    op.drop_table('sites')
