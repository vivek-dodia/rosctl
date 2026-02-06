"use client"

import type React from "react"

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
  ChevronDown,
  Shield,
  MapPin,
  Users,
  Activity,
  Radio,
  FileText,
  FolderOpen,
  Package,
  Settings,
  Thermometer,
  Key,
  Box,
  Phone,
  Link2,
  Waypoints,
  ArrowRightLeft,
  Cable,
  List,
  Lock,
  ShieldCheck,
  Clock,
  History,
  Cpu,
  Zap,
  Eye,
  Mail,
  Lightbulb,
  Monitor,
  Battery,
  MessageSquare,
  Bluetooth,
  Archive,
  Pencil,
  PanelLeft,
} from "lucide-react"
import { useState, useMemo } from "react"
import { useSettings } from "@/contexts/settings-context"
import { useSidebar } from "@/components/sidebar-provider"

export interface NavItem {
  icon: React.ElementType
  label: string
  id: string
  hasCrud?: boolean
  children?: { label: string; id: string; hasCrud?: boolean }[]
}

// Menu categories for visual grouping in settings (each menu still toggles independently)
export const MENU_CATEGORIES: { name: string; menuIds: string[] }[] = [
  {
    name: "Network",
    menuIds: ["interfaces-menu", "wireless", "bridge-menu", "switch-menu"],
  },
  {
    name: "IP & Routing",
    menuIds: ["ip", "ipv6", "routing"],
  },
  {
    name: "Security",
    menuIds: ["firewall-menu", "vpn"],
  },
  {
    name: "Services",
    menuIds: ["hotspot-menu", "proxy-menu", "snmp", "radius", "upnp", "user-manager"],
  },
  {
    name: "System",
    menuIds: ["system-overview", "tools-menu", "logs", "files", "containers", "capsman", "queues", "iot"],
  },
  {
    name: "Utilities",
    menuIds: ["neighbors", "backups", "terminal"],
  },
]

export const navItems: NavItem[] = [
  {
    icon: Network,
    label: "Interfaces",
    id: "interfaces-menu",
    children: [
      { label: "Overview", id: "interfaces-overview" },
      { label: "All Interfaces", id: "interfaces" },
      { label: "VLANs", id: "vlans", hasCrud: true },
      { label: "Bonding", id: "bonding" },
      { label: "Tunnels", id: "tunnels" },
      { label: "Interface Lists", id: "interface-lists" },
      { label: "VRRP", id: "vrrp" },
      { label: "PoE", id: "poe" },
    ],
  },
  { icon: Wifi, label: "Wireless", id: "wireless" },
  {
    icon: Layers,
    label: "Bridge",
    id: "bridge-menu",
    children: [
      { label: "Overview", id: "bridge-overview" },
      { label: "Bridges", id: "bridge", hasCrud: true },
      { label: "Ports", id: "bridge-ports", hasCrud: true },
      { label: "VLANs", id: "bridge-vlans" },
      { label: "Hosts", id: "bridge-hosts" },
    ],
  },
  {
    icon: Cpu,
    label: "Switch",
    id: "switch-menu",
    children: [
      { label: "Overview", id: "switch-overview" },
      { label: "Switch Chip", id: "switch-chip" },
      { label: "Ports", id: "switch-port" },
      { label: "VLANs", id: "switch-vlan" },
    ],
  },
  {
    icon: Globe,
    label: "IP",
    id: "ip",
    children: [
      { label: "Overview", id: "ip-overview" },
      { label: "ARP", id: "ip-arp" },
      { label: "Addresses", id: "ip-addresses" },
      { label: "Pools", id: "ip-pools" },
      { label: "DHCP Server", id: "ip-dhcp-server" },
      { label: "DHCP Client", id: "ip-dhcp-client" },
      { label: "DHCP Leases", id: "dhcp-leases" },
      { label: "DHCP Networks", id: "dhcp-networks" },
      { label: "DNS", id: "ip-dns" },
      { label: "Routes", id: "ip-routes" },
      { label: "Services", id: "ip-services" },
      { label: "Cloud", id: "cloud" },
      { label: "Kid Control", id: "kid-control" },
    ],
  },
  { icon: Globe2, label: "IPv6", id: "ipv6" },
  {
    icon: Shield,
    label: "Firewall",
    id: "firewall-menu",
    children: [
      { label: "Overview", id: "firewall-overview" },
      { label: "Filter Rules", id: "ip-firewall" },
      { label: "NAT", id: "firewall-nat" },
      { label: "Mangle", id: "firewall-mangle" },
      { label: "Raw", id: "firewall-raw" },
      { label: "Connections", id: "firewall-connections" },
      { label: "Address Lists", id: "firewall-address-lists" },
      { label: "Layer7", id: "layer7" },
    ],
  },
  {
    icon: Route,
    label: "Routing",
    id: "routing",
    children: [
      { label: "Overview", id: "routing-overview" },
      { label: "BGP", id: "routing-bgp" },
      { label: "OSPF", id: "routing-ospf" },
      { label: "Tables", id: "routing-tables" },
      { label: "Filters", id: "routing-filters" },
      { label: "BFD", id: "bfd" },
      { label: "IGMP Proxy", id: "igmp-proxy" },
      { label: "PIM", id: "pim" },
      { label: "MPLS", id: "mpls" },
    ],
  },
  {
    icon: Lock,
    label: "VPN",
    id: "vpn",
    children: [
      { label: "Overview", id: "vpn-overview" },
      { label: "WireGuard", id: "vpn-wireguard" },
      { label: "IPsec", id: "vpn-ipsec" },
      { label: "L2TP", id: "vpn-l2tp" },
      { label: "SSTP", id: "vpn-sstp" },
      { label: "OpenVPN", id: "vpn-openvpn" },
      { label: "PPP", id: "vpn-ppp" },
      { label: "PPP Secrets", id: "ppp-secrets" },
      { label: "PPP Profiles", id: "ppp-profiles" },
      { label: "PPPoE Server", id: "pppoe-server" },
      { label: "ZeroTier", id: "zerotier" },
    ],
  },
  {
    icon: Users,
    label: "Hotspot",
    id: "hotspot-menu",
    children: [
      { label: "Overview", id: "hotspot-overview" },
      { label: "Servers", id: "ip-hotspot" },
      { label: "Users", id: "hotspot-users" },
      { label: "Active", id: "hotspot-active" },
      { label: "Walled Garden", id: "hotspot-walled-garden" },
    ],
  },
  {
    icon: Server,
    label: "System",
    id: "system-overview",
    children: [
      { label: "Overview", id: "system-overview" },
      { label: "Packages", id: "system-packages" },
      { label: "Scheduler", id: "system-scheduler" },
      { label: "Scripts", id: "system-scripts" },
      { label: "Users", id: "system-users" },
      { label: "Certificates", id: "system-certificates" },
      { label: "History", id: "system-history" },
      { label: "Logging", id: "logging" },
      { label: "Watchdog", id: "watchdog" },
      { label: "Disk", id: "disk" },
      { label: "Partitions", id: "partitions" },
      { label: "Console", id: "console" },
      { label: "Note", id: "note" },
      { label: "LEDs", id: "leds" },
      { label: "LCD", id: "lcd" },
      { label: "UPS", id: "ups" },
      { label: "GPS", id: "gps" },
      { label: "Backup", id: "system-backup" },
      { label: "Reboot", id: "system-reboot" },
    ],
  },
  {
    icon: Globe,
    label: "Proxy",
    id: "proxy-menu",
    children: [
      { label: "Web Proxy", id: "web-proxy" },
      { label: "SOCKS", id: "socks" },
    ],
  },
  {
    icon: Wrench,
    label: "Tools",
    id: "tools-menu",
    children: [
      { label: "Overview", id: "tools-overview" },
      { label: "Ping/Trace", id: "tools", hasCrud: true },
      { label: "Netwatch", id: "netwatch" },
      { label: "Traffic Flow", id: "traffic-flow", hasCrud: true },
      { label: "Graphing", id: "graphing" },
      { label: "Sniffer", id: "sniffer", hasCrud: true },
      { label: "Profile", id: "profile" },
      { label: "E-mail", id: "email" },
      { label: "SMS", id: "sms" },
    ],
  },
  { icon: Activity, label: "SNMP", id: "snmp" },
  { icon: Key, label: "RADIUS", id: "radius" },
  { icon: ArrowRightLeft, label: "UPnP", id: "upnp" },
  { icon: Bluetooth, label: "IoT", id: "iot" },
  { icon: FileText, label: "Logs", id: "logs" },
  { icon: FolderOpen, label: "Files", id: "files" },
  { icon: Box, label: "Containers", id: "containers" },
  { icon: Radio, label: "CAPsMAN", id: "capsman" },
  { icon: Gauge, label: "Queues", id: "queues" },
  { icon: Users, label: "User Manager", id: "user-manager" },
  { icon: MapPin, label: "Neighbors", id: "neighbors" },
  { icon: Archive, label: "Backups", id: "backups" },
  { icon: Terminal, label: "Terminal", id: "terminal" },
]

interface DeviceSidebarProps {
  activeSection: string
  onSectionChange: (section: string) => void
  terminalEnabled?: boolean
  canManageDevices?: boolean
  isAgentMode?: boolean
}

export function DeviceSidebar({ activeSection, onSectionChange, terminalEnabled = false, canManageDevices = false, isAgentMode = false }: DeviceSidebarProps) {
  const [expandedItems, setExpandedItems] = useState<string[]>([])
  const { isMenuVisible } = useSettings()
  const { collapsed, toggle } = useSidebar()

  const toggleExpand = (id: string) => {
    if (expandedItems.includes(id)) {
      setExpandedItems(expandedItems.filter((i) => i !== id))
    } else {
      setExpandedItems([...expandedItems, id])
    }
  }

  // Filter nav items by visibility settings
  const visibleNavItems = useMemo(() => {
    return navItems.filter(item => isMenuVisible(item.id))
  }, [isMenuVisible])

  // Sections that work with agent mode fetch
  // All sections use RouterOS API, so they all work with agent mode
  const agentEnabledSections = [
    // Main sections
    "interfaces-overview",
    "interfaces",
    "vlans",
    "bonding",
    "tunnels",
    "interface-lists",
    "vrrp",
    "poe",
    "wireless",
    // Bridge submenu
    "bridge-overview",
    "bridge",
    "bridge-ports",
    "bridge-vlans",
    "bridge-hosts",
    "ipv6",
    "snmp",
    "radius",
    "upnp",
    "iot",
    "logs",
    "files",
    "containers",
    "capsman",
    "queues",
    "user-manager",
    "neighbors",
    "tools",
    // Switch submenu
    "switch-overview",
    "switch-chip",
    "switch-port",
    "switch-vlan",
    // IP submenu
    "ip-overview",
    "ip-arp",
    "ip-addresses",
    "ip-pools",
    "ip-dhcp-server",
    "ip-dhcp-client",
    "dhcp-leases",
    "dhcp-networks",
    "ip-dns",
    "ip-firewall",
    "ip-routes",
    "ip-hotspot",
    "ip-services",
    "cloud",
    "kid-control",
    // Firewall submenu
    "firewall-overview",
    "firewall-nat",
    "firewall-mangle",
    "firewall-raw",
    "firewall-connections",
    "firewall-address-lists",
    "layer7",
    // Routing submenu
    "routing-overview",
    "routing-bgp",
    "routing-ospf",
    "routing-tables",
    "routing-filters",
    "bfd",
    "igmp-proxy",
    "pim",
    "mpls",
    // VPN submenu
    "vpn-overview",
    "vpn-wireguard",
    "vpn-ipsec",
    "vpn-l2tp",
    "vpn-sstp",
    "vpn-openvpn",
    "vpn-ppp",
    "ppp-secrets",
    "ppp-profiles",
    "pppoe-server",
    "zerotier",
    // Hotspot submenu
    "hotspot-overview",
    "hotspot-users",
    "hotspot-active",
    "hotspot-walled-garden",
    // System submenu
    "system-overview",
    "system-packages",
    "system-scheduler",
    "system-scripts",
    "system-users",
    "system-certificates",
    "system-history",
    "logging",
    "watchdog",
    "disk",
    "partitions",
    "console",
    "note",
    "leds",
    "lcd",
    "ups",
    "gps",
    "system-backup",
    "system-reboot",
    // Proxy submenu
    "web-proxy",
    "socks",
    // Tools submenu
    "tools-overview",
    "netwatch",
    "traffic-flow",
    "graphing",
    "sniffer",
    "profile",
    "email",
    "sms",
    // Backups
    "backups",
  ]

  // For agent mode, show nav with supported sections enabled
  if (isAgentMode) {
    return (
      <aside className={`sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col overflow-hidden transition-[width] duration-200 ease-out ${collapsed ? "w-14" : "w-44"}`}>
        <nav className="flex flex-col flex-1 overflow-y-auto p-2 no-scrollbar gap-0.5">
          {/* Toggle button */}
          <button
            onClick={toggle}
            className={`w-full flex items-center py-2 rounded-md transition-colors duration-150 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02] ${collapsed ? "justify-center" : "gap-2.5 px-2.5"}`}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            <PanelLeft className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ease-out ${collapsed ? "rotate-0" : "rotate-180"}`} />
          </button>

          {/* Agent Mode Badge */}
          <div className={`flex items-center gap-2 px-3 py-2 text-muted-foreground text-sm mb-2 ${collapsed ? "justify-center" : ""}`}>
            <Radio className="h-4 w-4 flex-shrink-0" />
            <span className={`transition-[opacity,transform] duration-200 ease-out ${collapsed ? "opacity-0 scale-95 w-0 overflow-hidden" : "opacity-100 scale-100"}`}>Agent Mode</span>
          </div>

          {/* Show all visible nav items, enable those that work with agent fetch */}
          {visibleNavItems.map((item) => {
            const hasChildren = item.children && item.children.length > 0
            const isTerminal = item.id === "terminal"
            const isEnabled = agentEnabledSections.includes(item.id) || isTerminal
            const isExpanded = expandedItems.includes(item.id)
            const isActive = activeSection === item.id || activeSection.startsWith(`${item.id}-`)

            // Filter children to only enabled ones
            const enabledChildren = item.children?.filter(child =>
              agentEnabledSections.includes(child.id)
            )
            const hasEnabledChildren = enabledChildren && enabledChildren.length > 0

            // Skip items with no enabled children and not enabled themselves
            if (hasChildren && !hasEnabledChildren && !isEnabled) {
              return null
            }

            return (
              <div key={item.id}>
                <button
                  onClick={() => {
                    if (collapsed) {
                      // When collapsed, navigate directly to first child or the item itself
                      if (hasEnabledChildren && enabledChildren && enabledChildren.length > 0) {
                        onSectionChange(enabledChildren[0].id)
                      } else if (isEnabled || (isTerminal && terminalEnabled)) {
                        onSectionChange(item.id)
                      }
                    } else if (hasChildren && hasEnabledChildren) {
                      toggleExpand(item.id)
                      // Also navigate to the first enabled child
                      if (enabledChildren && enabledChildren.length > 0) {
                        onSectionChange(enabledChildren[0].id)
                      }
                    } else if (isEnabled || (isTerminal && terminalEnabled)) {
                      onSectionChange(item.id)
                    }
                  }}
                  disabled={!isEnabled && !hasEnabledChildren && !(isTerminal && terminalEnabled)}
                  title={collapsed ? item.label : undefined}
                  className={`flex items-center gap-2.5 py-2 rounded-md transition-colors duration-150 text-left w-full ${
                    isActive
                      ? "bg-foreground/[0.03] text-foreground"
                      : !isEnabled && !hasEnabledChildren
                      ? "text-muted-foreground/40 cursor-default"
                      : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                  } ${collapsed ? "justify-center" : "px-3"}`}
                >
                  <item.icon className="h-5 w-5 flex-shrink-0" />
                  <span className={`text-sm flex-1 whitespace-nowrap transition-[opacity,transform] duration-200 ease-out ${collapsed ? "opacity-0 scale-95 w-0 overflow-hidden" : "opacity-100 scale-100"}`}>{item.label}</span>
                  {!collapsed && (item.hasCrud || item.children?.some(child => child.hasCrud)) && (
                    <Pencil className="h-3 w-3 text-muted-foreground/50" />
                  )}
                  {!collapsed && isTerminal && !terminalEnabled && (
                    <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground/70">Off</span>
                  )}
                  {!collapsed && hasEnabledChildren && (
                    <ChevronDown className={`h-3 w-3 transition-transform duration-200 ease-out ${isExpanded ? "rotate-0" : "-rotate-90"}`} />
                  )}
                </button>

                {!collapsed && hasEnabledChildren && (
                  <div
                    className={`ml-4 flex flex-col gap-0.5 overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
                      isExpanded ? "max-h-[500px] opacity-100 mt-1 mb-1" : "max-h-0 opacity-0"
                    }`}
                  >
                    {enabledChildren?.map((child) => (
                      <button
                        key={child.id}
                        onClick={() => onSectionChange(child.id)}
                        className={`flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors duration-150 text-left ${
                          activeSection === child.id
                            ? "bg-foreground/[0.03] text-foreground"
                            : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                        }`}
                      >
                        <span className="text-sm whitespace-nowrap">{child.label}</span>
                        {child.hasCrud && (
                          <Pencil className="h-3 w-3 text-muted-foreground/50" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
      </aside>
    )
  }

  return (
    <aside className={`sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col overflow-hidden transition-[width] duration-200 ease-out ${collapsed ? "w-14" : "w-44"}`}>
      <nav className="flex flex-col flex-1 overflow-y-auto p-2 no-scrollbar gap-0.5">
        {/* Toggle button */}
        <button
          onClick={toggle}
          className={`w-full flex items-center py-2 rounded-md transition-colors duration-150 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02] ${collapsed ? "justify-center" : "gap-2.5 px-2.5"}`}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <PanelLeft className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ease-out ${collapsed ? "rotate-0" : "rotate-180"}`} />
        </button>

        {visibleNavItems.map((item) => {
          const isExpanded = expandedItems.includes(item.id)
          const isActive = activeSection === item.id || activeSection.startsWith(`${item.id}-`) ||
            (item.children?.some(child => activeSection === child.id))
          const hasChildren = item.children && item.children.length > 0
          const isTerminal = item.id === "terminal"
          const isDisabled = isTerminal && !terminalEnabled

          // Hide restricted sections for viewers
          const restrictedSections = ["system-backup", "system-reboot"]
          const filteredChildren = item.children?.filter(
            child => canManageDevices || !restrictedSections.includes(child.id)
          )

          return (
            <div key={item.id}>
              <button
                onClick={() => {
                  if (collapsed) {
                    // When collapsed, navigate directly to first child or the item itself
                    if (hasChildren && filteredChildren && filteredChildren.length > 0) {
                      onSectionChange(filteredChildren[0].id)
                    } else if (!isDisabled) {
                      onSectionChange(item.id)
                    }
                  } else if (hasChildren) {
                    toggleExpand(item.id)
                    // Also navigate to the first child
                    if (filteredChildren && filteredChildren.length > 0) {
                      onSectionChange(filteredChildren[0].id)
                    }
                  } else {
                    onSectionChange(item.id)
                  }
                }}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-2.5 py-2 rounded-md transition-colors duration-150 text-left w-full ${
                  isActive
                    ? "bg-foreground/[0.03] text-foreground"
                    : isDisabled
                    ? "text-muted-foreground/50"
                    : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                } ${collapsed ? "justify-center" : "px-3"}`}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                <span className={`text-sm flex-1 whitespace-nowrap transition-[opacity,transform] duration-200 ease-out ${collapsed ? "opacity-0 scale-95 w-0 overflow-hidden" : "opacity-100 scale-100"}`}>
                  {item.label}
                </span>
                {!collapsed && (item.hasCrud || item.children?.some(child => child.hasCrud)) && (
                  <Pencil className="h-3 w-3 text-muted-foreground/50" />
                )}
                {!collapsed && isDisabled && (
                  <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground/70">Off</span>
                )}
                {!collapsed && hasChildren && (
                  <ChevronDown className={`h-3 w-3 transition-transform duration-200 ease-out ${isExpanded ? "rotate-0" : "-rotate-90"}`} />
                )}
              </button>

              {!collapsed && (
                <div
                  className={`ml-4 flex flex-col gap-0.5 overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
                    hasChildren && isExpanded ? "max-h-[800px] opacity-100 mt-1 mb-1" : "max-h-0 opacity-0"
                  }`}
                >
                  {filteredChildren?.map((child) => (
                    <button
                      key={child.id}
                      onClick={() => onSectionChange(child.id)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-md transition-colors duration-150 text-left ${
                        activeSection === child.id
                          ? "bg-foreground/[0.03] text-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                      }`}
                    >
                      <span className="text-sm whitespace-nowrap">{child.label}</span>
                      {child.hasCrud && (
                        <Pencil className="h-3 w-3 text-muted-foreground/50" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </nav>
    </aside>
  )
}
