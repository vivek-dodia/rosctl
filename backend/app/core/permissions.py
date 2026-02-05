"""Permission action definitions for granular access control.

This module defines all available permission actions that can be assigned
to permission sets. Actions follow a naming convention:

- {menu-or-submenu}:write - Can add/edit/delete items in that section
- {special-action} - Special permissions like terminal access

View access is always allowed - permissions only control write operations.
"""

# All available permission actions with descriptions
# Grouped by category for UI organization
AVAILABLE_ACTIONS = {
    # =========================================================================
    # NETWORK
    # =========================================================================
    "vlans:write": "Manage VLANs (add/edit/delete)",
    "bonding:write": "Manage bonding interfaces",
    "tunnels:write": "Manage tunnels",
    "interface-lists:write": "Manage interface lists",
    "vrrp:write": "Manage VRRP configuration",

    # Bridge
    "bridge:write": "Manage bridges (add/edit/delete)",
    "bridge-ports:write": "Manage bridge ports",
    "bridge-vlans:write": "Manage bridge VLANs",

    # Switch
    "switch-port:write": "Manage switch ports",
    "switch-vlan:write": "Manage switch VLANs",

    # =========================================================================
    # IP & ROUTING
    # =========================================================================
    "ip-arp:write": "Manage ARP entries",
    "ip-addresses:write": "Manage IP addresses",
    "ip-pools:write": "Manage IP pools",
    "ip-dhcp-server:write": "Manage DHCP server",
    "ip-dhcp-client:write": "Manage DHCP client",
    "dhcp-leases:write": "Manage DHCP leases",
    "dhcp-networks:write": "Manage DHCP networks",
    "ip-dns:write": "Manage DNS settings",
    "ip-routes:write": "Manage IP routes",
    "ip-services:write": "Manage IP services",

    # Routing protocols
    "routing-bgp:write": "Manage BGP configuration",
    "routing-ospf:write": "Manage OSPF configuration",
    "routing-filters:write": "Manage routing filters",

    # =========================================================================
    # SECURITY
    # =========================================================================
    # Firewall
    "ip-firewall:write": "Manage firewall filter rules",
    "firewall-nat:write": "Manage NAT rules",
    "firewall-mangle:write": "Manage mangle rules",
    "firewall-raw:write": "Manage raw firewall rules",
    "firewall-address-lists:write": "Manage firewall address lists",
    "layer7:write": "Manage Layer 7 protocols",

    # VPN
    "vpn-wireguard:write": "Manage WireGuard VPN",
    "vpn-ipsec:write": "Manage IPsec VPN",
    "vpn-l2tp:write": "Manage L2TP VPN",
    "vpn-sstp:write": "Manage SSTP VPN",
    "vpn-openvpn:write": "Manage OpenVPN",
    "vpn-ppp:write": "Manage PPP settings",
    "ppp-secrets:write": "Manage PPP secrets",
    "ppp-profiles:write": "Manage PPP profiles",
    "pppoe-server:write": "Manage PPPoE server",
    "zerotier:write": "Manage ZeroTier",

    # =========================================================================
    # SERVICES
    # =========================================================================
    # Hotspot
    "ip-hotspot:write": "Manage Hotspot configuration",
    "hotspot-users:write": "Manage Hotspot users",
    "hotspot-walled-garden:write": "Manage Hotspot walled garden",

    # Proxy
    "web-proxy:write": "Manage web proxy",
    "socks:write": "Manage SOCKS proxy",

    # Other services
    "snmp:write": "Manage SNMP settings",
    "radius:write": "Manage RADIUS settings",
    "upnp:write": "Manage UPnP settings",
    "user-manager:write": "Manage User Manager",

    # =========================================================================
    # SYSTEM
    # =========================================================================
    "system-scheduler:write": "Manage scheduler tasks",
    "system-scripts:write": "Manage scripts",
    "system-users:write": "Manage system users (RouterOS)",
    "system-certificates:write": "Manage certificates",
    "logging:write": "Manage logging settings",
    "watchdog:write": "Manage watchdog settings",
    "note:write": "Manage device notes",
    "leds:write": "Manage LED settings",

    # Tools
    "tools:write": "Manage tools settings",
    "netwatch:write": "Manage Netwatch",
    "traffic-flow:write": "Manage traffic flow",
    "graphing:write": "Manage graphing",
    "sniffer:write": "Manage packet sniffer",
    "email:write": "Manage email settings",
    "sms:write": "Manage SMS settings",

    # Other system
    "files:write": "Manage files",
    "containers:write": "Manage containers",
    "capsman:write": "Manage CAPsMAN",
    "queues:write": "Manage queues",
    "iot:write": "Manage IoT settings",

    # =========================================================================
    # SPECIAL PERMISSIONS
    # =========================================================================
    # Terminal access
    "terminal": "SSH terminal access",

    # Backup operations
    "backup:create": "Create device backups",
    "backup:delete": "Delete backups",
    "backup:download": "Download backup files",
    "backup:github": "Push backups to GitHub",

    # System operations
    "system-reboot": "Reboot devices",

    # Device management
    "device:edit": "Edit device settings",
    "device:delete": "Delete devices",
}

# Group actions by category for UI display
ACTION_CATEGORIES = {
    "Network": [
        "vlans:write",
        "bonding:write",
        "tunnels:write",
        "interface-lists:write",
        "vrrp:write",
        "bridge:write",
        "bridge-ports:write",
        "bridge-vlans:write",
        "switch-port:write",
        "switch-vlan:write",
    ],
    "IP & Routing": [
        "ip-arp:write",
        "ip-addresses:write",
        "ip-pools:write",
        "ip-dhcp-server:write",
        "ip-dhcp-client:write",
        "dhcp-leases:write",
        "dhcp-networks:write",
        "ip-dns:write",
        "ip-routes:write",
        "ip-services:write",
        "routing-bgp:write",
        "routing-ospf:write",
        "routing-filters:write",
    ],
    "Security": [
        "ip-firewall:write",
        "firewall-nat:write",
        "firewall-mangle:write",
        "firewall-raw:write",
        "firewall-address-lists:write",
        "layer7:write",
        "vpn-wireguard:write",
        "vpn-ipsec:write",
        "vpn-l2tp:write",
        "vpn-sstp:write",
        "vpn-openvpn:write",
        "vpn-ppp:write",
        "ppp-secrets:write",
        "ppp-profiles:write",
        "pppoe-server:write",
        "zerotier:write",
    ],
    "Services": [
        "ip-hotspot:write",
        "hotspot-users:write",
        "hotspot-walled-garden:write",
        "web-proxy:write",
        "socks:write",
        "snmp:write",
        "radius:write",
        "upnp:write",
        "user-manager:write",
    ],
    "System": [
        "system-scheduler:write",
        "system-scripts:write",
        "system-users:write",
        "system-certificates:write",
        "logging:write",
        "watchdog:write",
        "note:write",
        "leds:write",
        "tools:write",
        "netwatch:write",
        "traffic-flow:write",
        "graphing:write",
        "sniffer:write",
        "email:write",
        "sms:write",
        "files:write",
        "containers:write",
        "capsman:write",
        "queues:write",
        "iot:write",
    ],
    "Special": [
        "terminal",
        "backup:create",
        "backup:delete",
        "backup:download",
        "backup:github",
        "system-reboot",
        "device:edit",
        "device:delete",
    ],
}


def get_action_description(action: str) -> str:
    """Get the human-readable description for an action."""
    return AVAILABLE_ACTIONS.get(action, action)


def is_valid_action(action: str) -> bool:
    """Check if an action is a valid, defined permission action."""
    return action in AVAILABLE_ACTIONS


def validate_actions(actions: list[str]) -> tuple[bool, list[str]]:
    """Validate a list of actions.

    Returns:
        Tuple of (is_valid, invalid_actions)
    """
    invalid = [a for a in actions if not is_valid_action(a)]
    return len(invalid) == 0, invalid
