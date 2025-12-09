"""Switch from SSH to RouterOS API

Revision ID: 002
Revises: 001
Create Date: 2025-01-01 00:00:01.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Add new API columns
    op.add_column("devices", sa.Column("api_port", sa.Integer(), nullable=True, server_default="8728"))
    op.add_column("devices", sa.Column("api_ssl", sa.Boolean(), nullable=True, server_default="false"))
    op.add_column("devices", sa.Column("api_user", sa.String(length=100), nullable=True))
    op.add_column("devices", sa.Column("api_password", sa.String(length=255), nullable=True))

    # Copy data from ssh columns to api columns
    op.execute("UPDATE devices SET api_user = ssh_user WHERE ssh_user IS NOT NULL")
    op.execute("UPDATE devices SET api_password = ssh_password WHERE ssh_password IS NOT NULL")

    # Make api_user NOT NULL after copying data
    op.alter_column("devices", "api_user", nullable=False)
    op.alter_column("devices", "api_port", nullable=False)
    op.alter_column("devices", "api_ssl", nullable=False)

    # Drop old SSH columns
    op.drop_column("devices", "ssh_port")
    op.drop_column("devices", "ssh_user")
    op.drop_column("devices", "ssh_password")
    op.drop_column("devices", "ssh_key")


def downgrade() -> None:
    # Add back SSH columns
    op.add_column("devices", sa.Column("ssh_port", sa.Integer(), nullable=True, server_default="22"))
    op.add_column("devices", sa.Column("ssh_user", sa.String(length=100), nullable=True))
    op.add_column("devices", sa.Column("ssh_password", sa.String(length=255), nullable=True))
    op.add_column("devices", sa.Column("ssh_key", sa.Text(), nullable=True))

    # Copy data back from api columns to ssh columns
    op.execute("UPDATE devices SET ssh_user = api_user WHERE api_user IS NOT NULL")
    op.execute("UPDATE devices SET ssh_password = api_password WHERE api_password IS NOT NULL")

    # Make ssh_user NOT NULL after copying data
    op.alter_column("devices", "ssh_user", nullable=False)
    op.alter_column("devices", "ssh_port", nullable=False)

    # Drop API columns
    op.drop_column("devices", "api_port")
    op.drop_column("devices", "api_ssl")
    op.drop_column("devices", "api_user")
    op.drop_column("devices", "api_password")
