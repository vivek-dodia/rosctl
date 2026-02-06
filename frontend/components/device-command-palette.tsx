"use client"

import * as React from "react"
import { useCallback, useEffect, useState } from "react"
import {
  Network,
  Wifi,
  Layers,
  Globe,
  Globe2,
  Route,
  Server,
  Gauge,
  Wrench,
  Terminal,
  Shield,
  MapPin,
  Users,
  Activity,
  Radio,
  FileText,
  FolderOpen,
  Package,
  Key,
  Box,
  Lock,
  ArrowRightLeft,
  Bluetooth,
  Cpu,
  Clock,
  RotateCw,
  ArrowLeft,
  Power,
  ChevronRight,
  Zap,
  Archive,
  Workflow,
} from "lucide-react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"

// Type for searchable menu items
interface SearchableMenuItem {
  id: string
  label: string
  category: string
  categoryIcon: React.ElementType
  keywords: string[]
  path?: string // Breadcrumb path like "IP → DHCP Server"
}

// All menu items with search keywords for better discoverability
const menuItems: SearchableMenuItem[] = [
  // Flows
  { id: "flows-overview", label: "Overview", category: "Flows", categoryIcon: Workflow, keywords: ["flow", "trace", "investigate", "debug", "diagnostic"], path: "Flows → Overview" },
  { id: "flow-mac-trace", label: "MAC Trace", category: "Flows", categoryIcon: Workflow, keywords: ["mac", "address", "trace", "arp", "dhcp", "bridge", "fdb", "find", "search", "locate"], path: "Flows → MAC Trace" },

  // Interfaces
  { id: "interfaces-overview", label: "Overview", category: "Interfaces", categoryIcon: Network, keywords: ["interface", "network", "overview", "summary"], path: "Interfaces → Overview" },
  { id: "interfaces", label: "All Interfaces", category: "Interfaces", categoryIcon: Network, keywords: ["interface", "ethernet", "port", "ether", "sfp", "network"], path: "Interfaces → All" },
  { id: "vlans", label: "VLANs", category: "Interfaces", categoryIcon: Network, keywords: ["vlan", "virtual", "lan", "tagging", "802.1q"], path: "Interfaces → VLANs" },
  { id: "bonding", label: "Bonding", category: "Interfaces", categoryIcon: Network, keywords: ["bond", "lacp", "aggregate", "trunk", "lag"], path: "Interfaces → Bonding" },
  { id: "tunnels", label: "Tunnels", category: "Interfaces", categoryIcon: Network, keywords: ["tunnel", "gre", "eoip", "ipip"], path: "Interfaces → Tunnels" },
  { id: "interface-lists", label: "Interface Lists", category: "Interfaces", categoryIcon: Network, keywords: ["list", "group", "interface"], path: "Interfaces → Lists" },
  { id: "vrrp", label: "VRRP", category: "Interfaces", categoryIcon: Network, keywords: ["vrrp", "failover", "redundancy", "virtual router"], path: "Interfaces → VRRP" },
  { id: "poe", label: "PoE", category: "Interfaces", categoryIcon: Network, keywords: ["poe", "power", "ethernet", "802.3af", "802.3at"], path: "Interfaces → PoE" },

  // Wireless
  { id: "wireless", label: "Wireless", category: "Wireless", categoryIcon: Wifi, keywords: ["wifi", "wireless", "wlan", "access point", "ap", "radio", "2.4ghz", "5ghz"], path: "Wireless" },

  // Bridge
  { id: "bridge-overview", label: "Overview", category: "Bridge", categoryIcon: Layers, keywords: ["bridge", "overview", "summary", "stats"], path: "Bridge → Overview" },
  { id: "bridge", label: "Bridges", category: "Bridge", categoryIcon: Layers, keywords: ["bridge", "switch", "layer2", "l2", "spanning tree", "stp"], path: "Bridge → Bridges" },
  { id: "bridge-ports", label: "Ports", category: "Bridge", categoryIcon: Layers, keywords: ["bridge", "port", "member", "pvid", "priority", "path cost"], path: "Bridge → Ports" },
  { id: "bridge-vlans", label: "VLANs", category: "Bridge", categoryIcon: Layers, keywords: ["bridge", "vlan", "tagged", "untagged", "trunk"], path: "Bridge → VLANs" },
  { id: "bridge-hosts", label: "Hosts", category: "Bridge", categoryIcon: Layers, keywords: ["bridge", "host", "mac", "fdb", "forwarding", "address table"], path: "Bridge → Hosts" },

  // Switch
  { id: "switch-overview", label: "Overview", category: "Switch", categoryIcon: Cpu, keywords: ["switch", "overview", "chip"], path: "Switch → Overview" },
  { id: "switch-chip", label: "Switch Chip", category: "Switch", categoryIcon: Cpu, keywords: ["switch", "chip", "hardware", "asic"], path: "Switch → Chip" },
  { id: "switch-port", label: "Ports", category: "Switch", categoryIcon: Cpu, keywords: ["switch", "port", "hardware"], path: "Switch → Ports" },
  { id: "switch-vlan", label: "VLANs", category: "Switch", categoryIcon: Cpu, keywords: ["switch", "vlan", "hardware", "802.1q"], path: "Switch → VLANs" },

  // IP
  { id: "ip-overview", label: "Overview", category: "IP", categoryIcon: Globe, keywords: ["ip", "overview", "summary"], path: "IP → Overview" },
  { id: "ip-arp", label: "ARP", category: "IP", categoryIcon: Globe, keywords: ["arp", "mac", "address", "resolution"], path: "IP → ARP" },
  { id: "ip-addresses", label: "Addresses", category: "IP", categoryIcon: Globe, keywords: ["ip", "address", "ipv4", "subnet"], path: "IP → Addresses" },
  { id: "ip-pools", label: "Pools", category: "IP", categoryIcon: Globe, keywords: ["pool", "ip", "range", "dhcp"], path: "IP → Pools" },
  { id: "ip-dhcp-server", label: "DHCP Server", category: "IP", categoryIcon: Globe, keywords: ["dhcp", "server", "dynamic", "ip", "lease"], path: "IP → DHCP Server" },
  { id: "ip-dhcp-client", label: "DHCP Client", category: "IP", categoryIcon: Globe, keywords: ["dhcp", "client", "dynamic", "ip"], path: "IP → DHCP Client" },
  { id: "dhcp-leases", label: "DHCP Leases", category: "IP", categoryIcon: Globe, keywords: ["dhcp", "lease", "client", "active"], path: "IP → DHCP Leases" },
  { id: "dhcp-networks", label: "DHCP Networks", category: "IP", categoryIcon: Globe, keywords: ["dhcp", "network", "subnet", "options"], path: "IP → DHCP Networks" },
  { id: "ip-dns", label: "DNS", category: "IP", categoryIcon: Globe, keywords: ["dns", "domain", "name", "server", "resolver", "cache"], path: "IP → DNS" },
  { id: "ip-routes", label: "Routes", category: "IP", categoryIcon: Globe, keywords: ["route", "routing", "gateway", "default", "static"], path: "IP → Routes" },
  { id: "ip-services", label: "Services", category: "IP", categoryIcon: Globe, keywords: ["service", "port", "api", "ssh", "winbox", "telnet", "ftp", "www"], path: "IP → Services" },
  { id: "cloud", label: "Cloud", category: "IP", categoryIcon: Globe, keywords: ["cloud", "ddns", "dynamic dns"], path: "IP → Cloud" },
  { id: "kid-control", label: "Kid Control", category: "IP", categoryIcon: Globe, keywords: ["kid", "parental", "control", "filter"], path: "IP → Kid Control" },

  // IPv6
  { id: "ipv6", label: "IPv6", category: "IPv6", categoryIcon: Globe2, keywords: ["ipv6", "ip6", "dual stack", "slaac"], path: "IPv6" },

  // Firewall
  { id: "firewall-overview", label: "Overview", category: "Firewall", categoryIcon: Shield, keywords: ["firewall", "overview", "security"], path: "Firewall → Overview" },
  { id: "ip-firewall", label: "Filter Rules", category: "Firewall", categoryIcon: Shield, keywords: ["firewall", "filter", "rule", "drop", "accept", "chain", "forward", "input", "output"], path: "Firewall → Filter Rules" },
  { id: "firewall-nat", label: "NAT", category: "Firewall", categoryIcon: Shield, keywords: ["nat", "masquerade", "srcnat", "dstnat", "port forward", "redirect"], path: "Firewall → NAT" },
  { id: "firewall-mangle", label: "Mangle", category: "Firewall", categoryIcon: Shield, keywords: ["mangle", "mark", "packet", "connection", "qos"], path: "Firewall → Mangle" },
  { id: "firewall-raw", label: "Raw", category: "Firewall", categoryIcon: Shield, keywords: ["raw", "notrack", "prerouting"], path: "Firewall → Raw" },
  { id: "firewall-connections", label: "Connections", category: "Firewall", categoryIcon: Shield, keywords: ["connection", "tracking", "conntrack", "established", "related"], path: "Firewall → Connections" },
  { id: "firewall-address-lists", label: "Address Lists", category: "Firewall", categoryIcon: Shield, keywords: ["address", "list", "blocklist", "whitelist", "blacklist"], path: "Firewall → Address Lists" },
  { id: "layer7", label: "Layer7", category: "Firewall", categoryIcon: Shield, keywords: ["layer7", "l7", "protocol", "regex", "pattern", "dpi"], path: "Firewall → Layer7" },

  // Routing
  { id: "routing-overview", label: "Overview", category: "Routing", categoryIcon: Route, keywords: ["routing", "overview"], path: "Routing → Overview" },
  { id: "routing-bgp", label: "BGP", category: "Routing", categoryIcon: Route, keywords: ["bgp", "border gateway", "as", "autonomous", "peer"], path: "Routing → BGP" },
  { id: "routing-ospf", label: "OSPF", category: "Routing", categoryIcon: Route, keywords: ["ospf", "open shortest path", "area", "lsa"], path: "Routing → OSPF" },
  { id: "routing-tables", label: "Tables", category: "Routing", categoryIcon: Route, keywords: ["routing", "table", "fib"], path: "Routing → Tables" },
  { id: "routing-filters", label: "Filters", category: "Routing", categoryIcon: Route, keywords: ["routing", "filter", "rule", "policy"], path: "Routing → Filters" },
  { id: "bfd", label: "BFD", category: "Routing", categoryIcon: Route, keywords: ["bfd", "bidirectional", "forwarding", "detection"], path: "Routing → BFD" },
  { id: "igmp-proxy", label: "IGMP Proxy", category: "Routing", categoryIcon: Route, keywords: ["igmp", "multicast", "proxy"], path: "Routing → IGMP Proxy" },
  { id: "pim", label: "PIM", category: "Routing", categoryIcon: Route, keywords: ["pim", "multicast", "protocol independent"], path: "Routing → PIM" },
  { id: "mpls", label: "MPLS", category: "Routing", categoryIcon: Route, keywords: ["mpls", "label", "switching", "ldp", "vpls"], path: "Routing → MPLS" },

  // VPN
  { id: "vpn-overview", label: "Overview", category: "VPN", categoryIcon: Lock, keywords: ["vpn", "overview"], path: "VPN → Overview" },
  { id: "vpn-wireguard", label: "WireGuard", category: "VPN", categoryIcon: Lock, keywords: ["wireguard", "wg", "vpn", "tunnel", "peer"], path: "VPN → WireGuard" },
  { id: "vpn-ipsec", label: "IPsec", category: "VPN", categoryIcon: Lock, keywords: ["ipsec", "ike", "vpn", "tunnel", "phase1", "phase2", "sa"], path: "VPN → IPsec" },
  { id: "vpn-l2tp", label: "L2TP", category: "VPN", categoryIcon: Lock, keywords: ["l2tp", "vpn", "tunnel", "layer2"], path: "VPN → L2TP" },
  { id: "vpn-sstp", label: "SSTP", category: "VPN", categoryIcon: Lock, keywords: ["sstp", "vpn", "ssl", "https"], path: "VPN → SSTP" },
  { id: "vpn-openvpn", label: "OpenVPN", category: "VPN", categoryIcon: Lock, keywords: ["openvpn", "ovpn", "vpn", "ssl", "tun", "tap"], path: "VPN → OpenVPN" },
  { id: "vpn-ppp", label: "PPP", category: "VPN", categoryIcon: Lock, keywords: ["ppp", "point to point", "dial"], path: "VPN → PPP" },
  { id: "ppp-secrets", label: "PPP Secrets", category: "VPN", categoryIcon: Lock, keywords: ["ppp", "secret", "user", "password", "credentials"], path: "VPN → PPP Secrets" },
  { id: "ppp-profiles", label: "PPP Profiles", category: "VPN", categoryIcon: Lock, keywords: ["ppp", "profile", "settings"], path: "VPN → PPP Profiles" },
  { id: "pppoe-server", label: "PPPoE Server", category: "VPN", categoryIcon: Lock, keywords: ["pppoe", "server", "broadband", "dsl"], path: "VPN → PPPoE Server" },
  { id: "zerotier", label: "ZeroTier", category: "VPN", categoryIcon: Lock, keywords: ["zerotier", "sd-wan", "mesh", "vpn"], path: "VPN → ZeroTier" },

  // Hotspot
  { id: "hotspot-overview", label: "Overview", category: "Hotspot", categoryIcon: Users, keywords: ["hotspot", "overview", "captive portal"], path: "Hotspot → Overview" },
  { id: "ip-hotspot", label: "Servers", category: "Hotspot", categoryIcon: Users, keywords: ["hotspot", "server", "captive portal", "login"], path: "Hotspot → Servers" },
  { id: "hotspot-users", label: "Users", category: "Hotspot", categoryIcon: Users, keywords: ["hotspot", "user", "account", "voucher"], path: "Hotspot → Users" },
  { id: "hotspot-active", label: "Active", category: "Hotspot", categoryIcon: Users, keywords: ["hotspot", "active", "session", "connected"], path: "Hotspot → Active" },
  { id: "hotspot-walled-garden", label: "Walled Garden", category: "Hotspot", categoryIcon: Users, keywords: ["walled", "garden", "bypass", "whitelist"], path: "Hotspot → Walled Garden" },

  // System
  { id: "system-overview", label: "Overview", category: "System", categoryIcon: Server, keywords: ["system", "overview", "info", "uptime", "cpu", "memory", "resources"], path: "System → Overview" },
  { id: "system-packages", label: "Packages", category: "System", categoryIcon: Server, keywords: ["package", "install", "update", "upgrade", "routeros"], path: "System → Packages" },
  { id: "system-scheduler", label: "Scheduler", category: "System", categoryIcon: Server, keywords: ["scheduler", "cron", "task", "schedule", "timer"], path: "System → Scheduler" },
  { id: "system-scripts", label: "Scripts", category: "System", categoryIcon: Server, keywords: ["script", "automation", "rsc", "code"], path: "System → Scripts" },
  { id: "system-users", label: "Users", category: "System", categoryIcon: Server, keywords: ["user", "admin", "permission", "group", "access"], path: "System → Users" },
  { id: "system-certificates", label: "Certificates", category: "System", categoryIcon: Server, keywords: ["certificate", "ssl", "tls", "https", "ca", "csr"], path: "System → Certificates" },
  { id: "system-history", label: "History", category: "System", categoryIcon: Server, keywords: ["history", "changes", "audit", "log"], path: "System → History" },
  { id: "logging", label: "Logging", category: "System", categoryIcon: Server, keywords: ["log", "syslog", "debug", "error", "warning"], path: "System → Logging" },
  { id: "watchdog", label: "Watchdog", category: "System", categoryIcon: Server, keywords: ["watchdog", "ping", "monitor", "reboot"], path: "System → Watchdog" },
  { id: "disk", label: "Disk", category: "System", categoryIcon: Server, keywords: ["disk", "storage", "flash", "usb"], path: "System → Disk" },
  { id: "partitions", label: "Partitions", category: "System", categoryIcon: Server, keywords: ["partition", "disk", "storage"], path: "System → Partitions" },
  { id: "console", label: "Console", category: "System", categoryIcon: Server, keywords: ["console", "serial", "port"], path: "System → Console" },
  { id: "note", label: "Note", category: "System", categoryIcon: Server, keywords: ["note", "comment", "description"], path: "System → Note" },
  { id: "leds", label: "LEDs", category: "System", categoryIcon: Server, keywords: ["led", "light", "indicator"], path: "System → LEDs" },
  { id: "lcd", label: "LCD", category: "System", categoryIcon: Server, keywords: ["lcd", "display", "screen"], path: "System → LCD" },
  { id: "ups", label: "UPS", category: "System", categoryIcon: Server, keywords: ["ups", "battery", "power", "backup"], path: "System → UPS" },
  { id: "gps", label: "GPS", category: "System", categoryIcon: Server, keywords: ["gps", "location", "coordinates", "position"], path: "System → GPS" },
  { id: "system-backup", label: "Backup", category: "System", categoryIcon: Server, keywords: ["backup", "export", "save", "restore", "configuration"], path: "System → Backup" },
  { id: "system-reboot", label: "Reboot", category: "System", categoryIcon: Server, keywords: ["reboot", "restart", "shutdown", "power"], path: "System → Reboot" },

  // Proxy
  { id: "web-proxy", label: "Web Proxy", category: "Proxy", categoryIcon: Globe, keywords: ["proxy", "http", "cache", "transparent"], path: "Proxy → Web Proxy" },
  { id: "socks", label: "SOCKS", category: "Proxy", categoryIcon: Globe, keywords: ["socks", "socks5", "proxy"], path: "Proxy → SOCKS" },

  // Tools
  { id: "tools-overview", label: "Overview", category: "Tools", categoryIcon: Wrench, keywords: ["tools", "overview", "utilities"], path: "Tools → Overview" },
  { id: "tools", label: "Ping/Trace", category: "Tools", categoryIcon: Wrench, keywords: ["ping", "traceroute", "trace", "mtr", "diagnostic"], path: "Tools → Ping/Trace" },
  { id: "netwatch", label: "Netwatch", category: "Tools", categoryIcon: Wrench, keywords: ["netwatch", "monitor", "ping", "up", "down"], path: "Tools → Netwatch" },
  { id: "traffic-flow", label: "Traffic Flow", category: "Tools", categoryIcon: Wrench, keywords: ["traffic", "flow", "netflow", "ipfix"], path: "Tools → Traffic Flow" },
  { id: "graphing", label: "Graphing", category: "Tools", categoryIcon: Wrench, keywords: ["graph", "chart", "statistics", "bandwidth"], path: "Tools → Graphing" },
  { id: "sniffer", label: "Sniffer", category: "Tools", categoryIcon: Wrench, keywords: ["sniffer", "packet", "capture", "pcap", "wireshark"], path: "Tools → Sniffer" },
  { id: "profile", label: "Profile", category: "Tools", categoryIcon: Wrench, keywords: ["profile", "cpu", "performance", "debug"], path: "Tools → Profile" },
  { id: "email", label: "E-mail", category: "Tools", categoryIcon: Wrench, keywords: ["email", "mail", "smtp", "alert", "notification"], path: "Tools → E-mail" },
  { id: "sms", label: "SMS", category: "Tools", categoryIcon: Wrench, keywords: ["sms", "text", "message", "modem", "lte"], path: "Tools → SMS" },

  // Single items
  { id: "snmp", label: "SNMP", category: "SNMP", categoryIcon: Activity, keywords: ["snmp", "monitoring", "oid", "trap", "community"], path: "SNMP" },
  { id: "radius", label: "RADIUS", category: "RADIUS", categoryIcon: Key, keywords: ["radius", "authentication", "aaa", "802.1x"], path: "RADIUS" },
  { id: "upnp", label: "UPnP", category: "UPnP", categoryIcon: ArrowRightLeft, keywords: ["upnp", "port", "forward", "automatic", "igd"], path: "UPnP" },
  { id: "iot", label: "IoT", category: "IoT", categoryIcon: Bluetooth, keywords: ["iot", "bluetooth", "lora", "sensor"], path: "IoT" },
  { id: "logs", label: "Logs", category: "Logs", categoryIcon: FileText, keywords: ["log", "message", "syslog", "error", "warning", "info"], path: "Logs" },
  { id: "files", label: "Files", category: "Files", categoryIcon: FolderOpen, keywords: ["file", "storage", "upload", "download", "ftp"], path: "Files" },
  { id: "containers", label: "Containers", category: "Containers", categoryIcon: Box, keywords: ["container", "docker", "pihole", "adguard"], path: "Containers" },
  { id: "capsman", label: "CAPsMAN", category: "CAPsMAN", categoryIcon: Radio, keywords: ["capsman", "caps", "controller", "wireless", "managed ap"], path: "CAPsMAN" },
  { id: "queues", label: "Queues", category: "Queues", categoryIcon: Gauge, keywords: ["queue", "qos", "bandwidth", "limit", "simple queue", "pcq"], path: "Queues" },
  { id: "user-manager", label: "User Manager", category: "User Manager", categoryIcon: Users, keywords: ["userman", "user manager", "radius", "hotspot", "billing"], path: "User Manager" },
  { id: "neighbors", label: "Neighbors", category: "Neighbors", categoryIcon: MapPin, keywords: ["neighbor", "discovery", "cdp", "lldp", "mndp"], path: "Neighbors" },
  { id: "backups", label: "Backups", category: "Backups", categoryIcon: Archive, keywords: ["backup", "config", "export", "download", "github", "restore"], path: "Backups" },
  { id: "terminal", label: "Terminal", category: "Terminal", categoryIcon: Terminal, keywords: ["terminal", "ssh", "cli", "command", "console", "shell"], path: "Terminal" },
]

// Quick actions
interface QuickAction {
  id: string
  label: string
  icon: React.ElementType
  keywords: string[]
  shortcut?: string
}

const quickActions: QuickAction[] = [
  { id: "refresh", label: "Refresh Data", icon: RotateCw, keywords: ["refresh", "reload", "update"], shortcut: "R" },
  { id: "devices", label: "Back to Devices", icon: ArrowLeft, keywords: ["devices", "back", "home", "exit", "list"], shortcut: "D" },
]

// Recent sections storage key
const RECENT_SECTIONS_KEY = "rosctl_recent_sections"
const MAX_RECENT = 5

interface DeviceCommandPaletteProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeSection: string
  onSectionChange: (section: string) => void
  onRefresh?: () => void
  onNavigateToDevices?: () => void
  deviceId: string
}

export function DeviceCommandPalette({
  open,
  onOpenChange,
  activeSection,
  onSectionChange,
  onRefresh,
  onNavigateToDevices,
  deviceId,
}: DeviceCommandPaletteProps) {
  const [recentSections, setRecentSections] = useState<string[]>([])

  // Load recent sections from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(`${RECENT_SECTIONS_KEY}_${deviceId}`)
        if (stored) {
          setRecentSections(JSON.parse(stored))
        }
      } catch {
        // Ignore parse errors
      }
    }
  }, [deviceId])

  // Save section to recent
  const saveToRecent = useCallback((sectionId: string) => {
    setRecentSections((prev) => {
      const filtered = prev.filter((id) => id !== sectionId)
      const updated = [sectionId, ...filtered].slice(0, MAX_RECENT)
      if (typeof window !== "undefined") {
        localStorage.setItem(`${RECENT_SECTIONS_KEY}_${deviceId}`, JSON.stringify(updated))
      }
      return updated
    })
  }, [deviceId])

  const handleSelect = useCallback((id: string) => {
    // Handle quick actions
    if (id === "refresh" && onRefresh) {
      onRefresh()
      onOpenChange(false)
      return
    }
    if (id === "devices" && onNavigateToDevices) {
      onNavigateToDevices()
      onOpenChange(false)
      return
    }

    // Handle section navigation
    saveToRecent(id)
    onSectionChange(id)
    onOpenChange(false)
  }, [onSectionChange, onOpenChange, onRefresh, onNavigateToDevices, saveToRecent])

  // Get recent menu items
  const recentMenuItems = recentSections
    .map((id) => menuItems.find((item) => item.id === id))
    .filter((item): item is SearchableMenuItem => item !== undefined && item.id !== activeSection)
    .slice(0, 3)

  // Group menu items by category
  const groupedItems = menuItems.reduce((acc, item) => {
    if (!acc[item.category]) {
      acc[item.category] = []
    }
    acc[item.category].push(item)
    return acc
  }, {} as Record<string, SearchableMenuItem[]>)

  // Custom filter that prioritizes exact matches over fuzzy matches
  const customFilter = useCallback((value: string, search: string): number => {
    const valueLower = value.toLowerCase()
    const searchLower = search.toLowerCase().trim()

    if (!searchLower) return 1

    // Split value into parts (label is typically the first word/phrase)
    const parts = valueLower.split(' ')
    const label = parts[0] || ''

    // Exact match on label - highest priority
    if (label === searchLower) return 1

    // Label starts with search term
    if (label.startsWith(searchLower)) return 0.9

    // Any word in value starts with search term
    if (parts.some(part => part.startsWith(searchLower))) return 0.8

    // Label contains search term
    if (label.includes(searchLower)) return 0.7

    // Any part contains the search term (keywords)
    if (valueLower.includes(searchLower)) return 0.6

    // No match
    return 0
  }, [])

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} filter={customFilter}>
      <CommandInput placeholder="Search sections, settings, or actions..." />
      <CommandList>
        <CommandEmpty>
          <div className="flex flex-col items-center gap-2">
            <Zap className="h-10 w-10 text-muted-foreground/30" />
            <p>No results found.</p>
            <p className="text-xs text-muted-foreground/50">Try different keywords</p>
          </div>
        </CommandEmpty>

        {/* Quick Actions */}
        <CommandGroup heading="Quick Actions">
          {quickActions.map((action) => (
            <CommandItem
              key={action.id}
              value={`${action.label} ${action.keywords.join(" ")}`}
              onSelect={() => handleSelect(action.id)}
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted/50">
                <action.icon className="h-4 w-4" />
              </div>
              <span className="font-medium">{action.label}</span>
              {action.shortcut && (
                <CommandShortcut>
                  <kbd className="px-1.5 py-0.5 rounded bg-muted/50 border border-border/30 text-[10px]">
                    ⌘{action.shortcut}
                  </kbd>
                </CommandShortcut>
              )}
            </CommandItem>
          ))}
        </CommandGroup>

        {/* Recent Sections */}
        {recentMenuItems.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Recent">
              {recentMenuItems.map((item) => (
                <CommandItem
                  key={item.id}
                  value={`recent ${item.label} ${item.keywords.join(" ")}`}
                  onSelect={() => handleSelect(item.id)}
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted/50">
                    <Clock className="h-4 w-4 text-muted-foreground/70" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{item.label}</span>
                    <span className="text-xs text-muted-foreground/60 flex items-center gap-1">
                      {item.path}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {/* All Sections grouped by category */}
        <CommandSeparator />
        {Object.entries(groupedItems).map(([category, items]) => (
          <CommandGroup key={category} heading={category}>
            {items.map((item) => {
              const isActive = item.id === activeSection
              return (
                <CommandItem
                  key={item.id}
                  value={`${item.label} ${item.category} ${item.keywords.join(" ")}`}
                  onSelect={() => handleSelect(item.id)}
                  className={isActive ? "opacity-50" : ""}
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted/50">
                    <item.categoryIcon className="h-4 w-4" />
                  </div>
                  <div className="flex flex-col gap-0.5 flex-1">
                    <span className="font-medium">{item.label}</span>
                    {item.path && item.path !== item.label && (
                      <span className="text-xs text-muted-foreground/60 flex items-center gap-1">
                        <ChevronRight className="h-3 w-3" />
                        {item.path}
                      </span>
                    )}
                  </div>
                  {isActive && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                      Active
                    </span>
                  )}
                </CommandItem>
              )
            })}
          </CommandGroup>
        ))}
      </CommandList>

      {/* Footer with keyboard hints */}
      <div className="flex items-center justify-between border-t border-border/30 px-4 py-3 text-xs text-muted-foreground/50">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↑</kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↓</kbd>
            <span>Navigate</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↵</kbd>
            <span>Select</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">esc</kbd>
            <span>Close</span>
          </span>
        </div>
        <span className="text-muted-foreground/40">
          {menuItems.length} sections
        </span>
      </div>
    </CommandDialog>
  )
}
