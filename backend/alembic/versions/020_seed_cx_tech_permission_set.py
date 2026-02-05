"""Seed CX Tech permission set with viewer + PVID change only

Revision ID: 020
Revises: 019
Create Date: 2024-02-05

"""
import uuid
import json
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '020'
down_revision = '019'
branch_labels = None
depends_on = None

# CX Tech gets viewer permissions (implicit) + only bridge port write for PVID changes
CX_TECH_ACTIONS = [
    "bridge-ports:write",
]


def upgrade() -> None:
    conn = op.get_bind()

    # Check if "CX Tech" permission set already exists
    result = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'CX Tech'")
    ).fetchone()

    if result:
        conn.execute(
            sa.text("UPDATE permission_sets SET actions = :actions WHERE id = :id"),
            {"actions": json.dumps(CX_TECH_ACTIONS), "id": result[0]},
        )
    else:
        conn.execute(
            sa.text(
                "INSERT INTO permission_sets (uuid, name, description, actions) "
                "VALUES (:uuid, :name, :description, :actions)"
            ),
            {
                "uuid": str(uuid.uuid4()),
                "name": "CX Tech",
                "description": "Viewer access with PVID change capability. All changes go through staging for superuser approval.",
                "actions": json.dumps(CX_TECH_ACTIONS),
            },
        )


def downgrade() -> None:
    conn = op.get_bind()
    conn.execute(sa.text("DELETE FROM permission_sets WHERE name = 'CX Tech'"))
