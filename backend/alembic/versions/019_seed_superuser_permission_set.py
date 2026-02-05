"""Seed superuser permission set and assign to superuser-role users

Revision ID: 019
Revises: 018
Create Date: 2024-02-05

"""
import uuid
import json
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision = '019'
down_revision = '018'
branch_labels = None
depends_on = None

# All available actions (must match app/core/permissions.py AVAILABLE_ACTIONS keys)
ALL_ACTIONS = [
    "vlans:write", "bonding:write", "tunnels:write", "interface-lists:write", "vrrp:write",
    "bridge:write", "bridge-ports:write", "bridge-vlans:write",
    "switch-port:write", "switch-vlan:write",
    "ip-arp:write", "ip-addresses:write", "ip-pools:write",
    "ip-dhcp-server:write", "ip-dhcp-client:write", "dhcp-leases:write", "dhcp-networks:write",
    "ip-dns:write", "ip-routes:write", "ip-services:write",
    "routing-bgp:write", "routing-ospf:write", "routing-filters:write",
    "ip-firewall:write", "firewall-nat:write", "firewall-mangle:write", "firewall-raw:write",
    "firewall-address-lists:write", "layer7:write",
    "vpn-wireguard:write", "vpn-ipsec:write", "vpn-l2tp:write", "vpn-sstp:write",
    "vpn-openvpn:write", "vpn-ppp:write", "ppp-secrets:write", "ppp-profiles:write",
    "pppoe-server:write", "zerotier:write",
    "ip-hotspot:write", "hotspot-users:write", "hotspot-walled-garden:write",
    "web-proxy:write", "socks:write", "snmp:write", "radius:write", "upnp:write", "user-manager:write",
    "system-scheduler:write", "system-scripts:write", "system-users:write", "system-certificates:write",
    "logging:write", "watchdog:write", "note:write", "leds:write",
    "tools:write", "netwatch:write", "traffic-flow:write", "graphing:write",
    "sniffer:write", "email:write", "sms:write",
    "files:write", "containers:write", "capsman:write", "queues:write", "iot:write",
    "terminal", "backup:create", "backup:delete", "backup:download", "backup:github",
    "system-reboot", "device:edit", "device:delete",
]


def upgrade() -> None:
    conn = op.get_bind()

    # Check if a "Superuser" permission set already exists
    result = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'Superuser'")
    ).fetchone()

    if result:
        ps_id = result[0]
        # Update actions to ensure all are present
        conn.execute(
            sa.text("UPDATE permission_sets SET actions = :actions WHERE id = :id"),
            {"actions": json.dumps(ALL_ACTIONS), "id": ps_id},
        )
    else:
        # Create the Superuser permission set
        conn.execute(
            sa.text(
                "INSERT INTO permission_sets (uuid, name, description, actions) "
                "VALUES (:uuid, :name, :description, :actions)"
            ),
            {
                "uuid": str(uuid.uuid4()),
                "name": "Superuser",
                "description": "Full access to all device operations",
                "actions": json.dumps(ALL_ACTIONS),
            },
        )

    # Get the permission set ID
    ps_row = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'Superuser'")
    ).fetchone()
    ps_id = ps_row[0]

    # Assign to all superuser-role users that don't already have a permission set
    conn.execute(
        sa.text(
            "UPDATE users SET permission_set_id = :ps_id "
            "WHERE role = 'superuser' AND permission_set_id IS NULL"
        ),
        {"ps_id": ps_id},
    )


def downgrade() -> None:
    conn = op.get_bind()

    # Unassign superuser permission set from users
    result = conn.execute(
        sa.text("SELECT id FROM permission_sets WHERE name = 'Superuser'")
    ).fetchone()

    if result:
        ps_id = result[0]
        conn.execute(
            sa.text("UPDATE users SET permission_set_id = NULL WHERE permission_set_id = :ps_id"),
            {"ps_id": ps_id},
        )
        conn.execute(
            sa.text("DELETE FROM permission_sets WHERE id = :id"),
            {"id": ps_id},
        )
