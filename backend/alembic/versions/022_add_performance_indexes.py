"""Add performance indexes for frequently queried columns

Revision ID: 022
Revises: 021
Create Date: 2024-02-06

"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '022'
down_revision = '021'
branch_labels = None
depends_on = None


def upgrade() -> None:
    # devices.serial - queried on every MQTT heartbeat + agent poll
    op.create_index("ix_devices_serial", "devices", ["serial"])

    # devices.connection_mode - filtered in multiple endpoints
    op.create_index("ix_devices_connection_mode", "devices", ["connection_mode"])

    # device_commands composite index - agent command polling
    op.create_index(
        "ix_device_commands_serial_status",
        "device_commands",
        ["serial", "status"],
    )

    # pending_devices.serial - checked during registration
    op.create_index("ix_pending_devices_serial", "pending_devices", ["serial"])

    # enrollment_keys.key - lookup during enrollment validation
    op.create_index("ix_enrollment_keys_key", "enrollment_keys", ["key"])


def downgrade() -> None:
    op.drop_index("ix_enrollment_keys_key", table_name="enrollment_keys")
    op.drop_index("ix_pending_devices_serial", table_name="pending_devices")
    op.drop_index("ix_device_commands_serial_status", table_name="device_commands")
    op.drop_index("ix_devices_connection_mode", table_name="devices")
    op.drop_index("ix_devices_serial", table_name="devices")
