"""Add interfaces:write action to CX Tech permission set

Revision ID: 021
Revises: 020
Create Date: 2024-02-05

"""
import json
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '021'
down_revision = '020'
branch_labels = None
depends_on = None

CX_TECH_ACTIONS = [
    "bridge-ports:write",
    "interfaces:write",
]


def upgrade() -> None:
    conn = op.get_bind()

    result = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'CX Tech'")
    ).fetchone()

    if result:
        conn.execute(
            sa.text("UPDATE permission_sets SET actions = :actions WHERE id = :id"),
            {"actions": json.dumps(CX_TECH_ACTIONS), "id": result[0]},
        )


def downgrade() -> None:
    conn = op.get_bind()

    result = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'CX Tech'")
    ).fetchone()

    if result:
        conn.execute(
            sa.text("UPDATE permission_sets SET actions = :actions WHERE id = :id"),
            {"actions": json.dumps(["bridge-ports:write"]), "id": result[0]},
        )
