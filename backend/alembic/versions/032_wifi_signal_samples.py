"""wifi_ap_samples: mean client signal and weak-client count per sample

Revision ID: 032
Revises: 031
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "032"
down_revision = "031"


def upgrade() -> None:
    op.add_column("wifi_ap_samples", sa.Column("signal_avg", sa.Integer(), nullable=True))
    op.add_column("wifi_ap_samples", sa.Column("clients_weak", sa.Integer(), nullable=True))


def downgrade() -> None:
    op.drop_column("wifi_ap_samples", "clients_weak")
    op.drop_column("wifi_ap_samples", "signal_avg")
