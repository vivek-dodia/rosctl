"""tickets: rosctl's side of the tasks stored in Vikunja, and the ticket a call belongs to

Revision ID: 040
Revises: 039
Create Date: 2026-12-14

"""
from alembic import op
import sqlalchemy as sa

revision = "040"
down_revision = "039"


def upgrade() -> None:
    op.create_table(
        "tickets",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("vikunja_task_id", sa.Integer(), nullable=False, unique=True),
        sa.Column("identifier", sa.String(32), nullable=False),
        sa.Column("title", sa.String(250), nullable=False),
        sa.Column("done", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("unit_id", sa.Integer(), sa.ForeignKey("units.id", ondelete="SET NULL"), nullable=True),
        sa.Column("contact_number", sa.String(20), nullable=True),
        sa.Column("contact_name", sa.String(150), nullable=True),
        sa.Column("assignee_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("created_by_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("opened_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_tickets_unit", "tickets", ["unit_id"])
    op.create_index("ix_tickets_assignee", "tickets", ["assignee_id"])
    op.create_index("ix_tickets_done", "tickets", ["done"])
    op.add_column("calls", sa.Column("ticket_id", sa.Integer(), sa.ForeignKey("tickets.id", ondelete="SET NULL"), nullable=True))
    op.create_index("ix_calls_ticket", "calls", ["ticket_id"])


def downgrade() -> None:
    op.drop_index("ix_calls_ticket", table_name="calls")
    op.drop_column("calls", "ticket_id")
    op.drop_table("tickets")
