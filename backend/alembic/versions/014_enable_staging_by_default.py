"""Enable staging by default for all devices

Revision ID: 014
Revises: 013
Create Date: 2025-02-03

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '014'
down_revision: Union[str, None] = '013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Update all existing devices to have staging enabled
    op.execute("UPDATE devices SET staging_enabled = true WHERE staging_enabled = false")


def downgrade() -> None:
    # Revert all devices to have staging disabled
    op.execute("UPDATE devices SET staging_enabled = false WHERE staging_enabled = true")
