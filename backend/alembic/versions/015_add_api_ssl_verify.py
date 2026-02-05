"""Add api_ssl_verify field to devices

Revision ID: 015
Revises: 014
Create Date: 2024-02-04

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '015'
down_revision = '014'
branch_labels = None
depends_on = None


def upgrade():
    # Add api_ssl_verify column with default False
    op.add_column('devices', sa.Column('api_ssl_verify', sa.Boolean(), nullable=False, server_default='false'))


def downgrade():
    op.drop_column('devices', 'api_ssl_verify')
