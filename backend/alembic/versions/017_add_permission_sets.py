"""Add permission_sets table and permission_set_id to users

Revision ID: 017
Revises: 016
Create Date: 2024-02-04

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = '017'
down_revision = '016'
branch_labels = None
depends_on = None


def upgrade():
    # Create permission_sets table
    op.create_table(
        'permission_sets',
        sa.Column('id', sa.Integer(), autoincrement=True, nullable=False),
        sa.Column('uuid', postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column('name', sa.String(length=100), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('actions', postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default='[]'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('name'),
        sa.UniqueConstraint('uuid'),
    )

    # Create index on permission_sets name for faster lookups
    op.create_index('idx_permission_sets_name', 'permission_sets', ['name'])

    # Add permission_set_id foreign key to users table
    op.add_column(
        'users',
        sa.Column('permission_set_id', sa.Integer(), nullable=True)
    )

    # Add foreign key constraint
    op.create_foreign_key(
        'fk_users_permission_set_id',
        'users',
        'permission_sets',
        ['permission_set_id'],
        ['id'],
        ondelete='SET NULL'
    )


def downgrade():
    # Remove foreign key constraint first
    op.drop_constraint('fk_users_permission_set_id', 'users', type_='foreignkey')

    # Remove permission_set_id column from users
    op.drop_column('users', 'permission_set_id')

    # Drop index
    op.drop_index('idx_permission_sets_name', table_name='permission_sets')

    # Drop permission_sets table
    op.drop_table('permission_sets')
