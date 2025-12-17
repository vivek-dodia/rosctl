"use client"

import type React from "react"

import {
  Network,
  Wifi,
  Layers,
  Globe,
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
} from "lucide-react"
import { useState } from "react"

interface NavItem {
  icon: React.ElementType
  label: string
  id: string
  children?: { label: string; id: string }[]
}

const navItems: NavItem[] = [
  { icon: Network, label: "Interfaces", id: "interfaces" },
  { icon: Wifi, label: "Wireless", id: "wireless" },
  { icon: Layers, label: "Bridge", id: "bridge" },
  {
    icon: Globe,
    label: "IP",
    id: "ip",
    children: [
      { label: "ARP", id: "ip-arp" },
      { label: "Addresses", id: "ip-addresses" },
      { label: "DHCP Server", id: "ip-dhcp-server" },
      { label: "DHCP Client", id: "ip-dhcp-client" },
      { label: "DNS", id: "ip-dns" },
      { label: "Firewall", id: "ip-firewall" },
      { label: "Routes", id: "ip-routes" },
    ],
  },
  { icon: Route, label: "Routing", id: "routing" },
  {
    icon: Server,
    label: "System",
    id: "system",
    children: [
      { label: "Identity", id: "system-identity" },
      { label: "Resources", id: "system-resources" },
      { label: "Scheduler", id: "system-scheduler" },
      { label: "Scripts", id: "system-scripts" },
      { label: "Users", id: "system-users" },
      { label: "Backup", id: "system-backup" },
      { label: "Reboot", id: "system-reboot" },
    ],
  },
  { icon: Gauge, label: "Queues", id: "queues" },
  { icon: Shield, label: "Firewall", id: "firewall" },
  { icon: Users, label: "User Manager", id: "user-manager" },
  { icon: MapPin, label: "Neighbors", id: "neighbors" },
  { icon: Activity, label: "Graphs", id: "graphs" },
  { icon: Wrench, label: "Tools", id: "tools" },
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
  const [expandedItems, setExpandedItems] = useState<string[]>(["ip", "system"])

  const toggleExpand = (id: string) => {
    if (expandedItems.includes(id)) {
      setExpandedItems(expandedItems.filter((i) => i !== id))
    } else {
      setExpandedItems([...expandedItems, id])
    }
  }

  // Sections that work with agent mode fetch
  // All sections use RouterOS API, so they all work with agent mode
  const agentEnabledSections = [
    // Main sections
    "interfaces",
    "wireless",
    "bridge",
    "routing",
    "queues",
    "firewall",
    "user-manager",
    "neighbors",
    "graphs",
    "tools",
    // IP submenu
    "ip-arp",
    "ip-addresses",
    "ip-dhcp-server",
    "ip-dhcp-client",
    "ip-dns",
    "ip-firewall",
    "ip-routes",
    // System submenu
    "system-identity",
    "system-resources",
    "system-scheduler",
    "system-scripts",
    "system-users",
    "system-backup",
    "system-reboot",
  ]

  // For agent mode, show nav with supported sections enabled
  if (isAgentMode) {
    return (
      <aside className="sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col overflow-hidden w-44">
        <nav className="flex flex-col flex-1 overflow-y-auto p-2 no-scrollbar gap-0.5">
          {/* Agent Mode Badge */}
          <div className="flex items-center gap-2 px-3 py-2 text-purple-400 text-sm mb-2">
            <Radio className="h-4 w-4" />
            <span>Agent Mode</span>
          </div>

          {/* Show all nav items, enable those that work with agent fetch */}
          {navItems.map((item) => {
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
                    if (hasChildren && hasEnabledChildren) {
                      toggleExpand(item.id)
                    } else if (isEnabled || (isTerminal && terminalEnabled)) {
                      onSectionChange(item.id)
                    }
                  }}
                  disabled={!isEnabled && !hasEnabledChildren && !(isTerminal && terminalEnabled)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-md transition-colors duration-150 text-left w-full ${
                    isActive
                      ? "bg-foreground/[0.03] text-foreground"
                      : !isEnabled && !hasEnabledChildren
                      ? "text-muted-foreground/40 cursor-default"
                      : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                  }`}
                >
                  <item.icon className="h-5 w-5 flex-shrink-0" />
                  <span className="text-sm flex-1 whitespace-nowrap">{item.label}</span>
                  {isTerminal && !terminalEnabled && (
                    <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground/70">Off</span>
                  )}
                  {hasEnabledChildren && (
                    <ChevronDown className={`h-3 w-3 transition-transform duration-200 ease-out ${isExpanded ? "rotate-0" : "-rotate-90"}`} />
                  )}
                </button>

                {hasEnabledChildren && (
                  <div
                    className={`ml-4 flex flex-col gap-0.5 overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
                      isExpanded ? "max-h-96 opacity-100 mt-1 mb-1" : "max-h-0 opacity-0"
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
    <aside className="sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col overflow-hidden w-44">
      <nav className="flex flex-col flex-1 overflow-y-auto p-2 no-scrollbar gap-0.5">
        {navItems.map((item) => {
          const isExpanded = expandedItems.includes(item.id)
          const isActive = activeSection === item.id || activeSection.startsWith(`${item.id}-`)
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
                  if (hasChildren) {
                    toggleExpand(item.id)
                  } else {
                    onSectionChange(item.id)
                  }
                }}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-md transition-colors duration-150 text-left ${
                  isActive
                    ? "bg-foreground/[0.03] text-foreground"
                    : isDisabled
                    ? "text-muted-foreground/50"
                    : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
                }`}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                <span className="text-sm flex-1 whitespace-nowrap">
                  {item.label}
                </span>
                {isDisabled && (
                  <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground/70">Off</span>
                )}
                {hasChildren && (
                  <ChevronDown className={`h-3 w-3 transition-transform duration-200 ease-out ${isExpanded ? "rotate-0" : "-rotate-90"}`} />
                )}
              </button>

              <div
                className={`ml-4 flex flex-col gap-0.5 overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
                  hasChildren && isExpanded ? "max-h-96 opacity-100 mt-1 mb-1" : "max-h-0 opacity-0"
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
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </nav>
    </aside>
  )
}
