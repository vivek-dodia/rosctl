"""WiFi client tracking: which AP a lease is on, per-AP client samples, device interface MACs

Revision ID: 030
Revises: 029
Create Date: 2026-11-10

"""
from alembic import op
import sqlalchemy as sa

revision = "030"
down_revision = "029"


def upgrade() -> None:
    # Lease ↔ access point association, stamped by the WiFi collector from registration tables
    op.add_column("kea_leases", sa.Column("ap_device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="SET NULL"), nullable=True))
    op.add_column("kea_leases", sa.Column("ap_interface", sa.String(64), nullable=True))
    op.add_column("kea_leases", sa.Column("ap_ssid", sa.String(64), nullable=True))
    op.add_column("kea_leases", sa.Column("ap_signal", sa.Integer(), nullable=True))
    op.add_column("kea_leases", sa.Column("ap_seen_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_kea_leases_ap_device_id", "kea_leases", ["ap_device_id"])

    # MACs of a device's interfaces (ethernet, bridge, wifi) so option-82 remote-ids and
    # registration tables can be mapped back to the switch / AP they came from
    op.add_column("devices", sa.Column("interface_macs", sa.JSON(), nullable=True))

    op.create_table(
        "wifi_ap_samples",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("device_id", sa.Integer(), sa.ForeignKey("devices.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sampled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("clients", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("authorized", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("clients_2g", sa.Integer(), nullable=True),
        sa.Column("clients_5g", sa.Integer(), nullable=True),
        sa.Column("clients_6g", sa.Integer(), nullable=True),
    )
    op.create_index("ix_wifi_ap_samples_sampled_at", "wifi_ap_samples", ["sampled_at"])
    op.create_index("ix_wifi_ap_samples_device_time", "wifi_ap_samples", ["device_id", "sampled_at"])


def downgrade() -> None:
    op.drop_table("wifi_ap_samples")
    op.drop_column("devices", "interface_macs")
    op.drop_index("ix_kea_leases_ap_device_id", table_name="kea_leases")
    for col in ("ap_seen_at", "ap_signal", "ap_ssid", "ap_interface", "ap_device_id"):
        op.drop_column("kea_leases", col)
