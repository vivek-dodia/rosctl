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
  ChevronRight,
  Shield,
  MapPin,
  Users,
  Activity,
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
}

export function DeviceSidebar({ activeSection, onSectionChange, terminalEnabled = false }: DeviceSidebarProps) {
  const [expandedItems, setExpandedItems] = useState<string[]>(["ip", "system"])

  const toggleExpand = (id: string) => {
    if (expandedItems.includes(id)) {
      setExpandedItems(expandedItems.filter((i) => i !== id))
    } else {
      setExpandedItems([...expandedItems, id])
    }
  }

  return (
    <aside className="w-52 bg-card rounded-2xl flex flex-col overflow-hidden">
      <div className="p-3 border-b border-border">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Navigation</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-2 no-scrollbar">
        {navItems.map((item) => {
          const isExpanded = expandedItems.includes(item.id)
          const isActive = activeSection === item.id || activeSection.startsWith(`${item.id}-`)
          const hasChildren = item.children && item.children.length > 0
          const isTerminal = item.id === "terminal"
          const isDisabled = isTerminal && !terminalEnabled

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
                className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-left ${
                  isActive
                    ? "bg-[#00B4E6]/10 text-[#00B4E6]"
                    : isDisabled
                    ? "text-muted-foreground/50"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                }`}
              >
                <item.icon className="h-4 w-4 flex-shrink-0" />
                <span className="text-sm flex-1">{item.label}</span>
                {isDisabled && (
                  <span className="text-[10px] bg-muted px-1.5 py-0.5 rounded text-muted-foreground/70">Off</span>
                )}
                {hasChildren &&
                  (isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />)}
              </button>

              {hasChildren && isExpanded && (
                <div className="ml-4 mt-1 mb-1 flex flex-col gap-0.5">
                  {item.children?.map((child) => (
                    <button
                      key={child.id}
                      onClick={() => onSectionChange(child.id)}
                      className={`flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors text-left ${
                        activeSection === child.id
                          ? "bg-[#00B4E6]/10 text-[#00B4E6]"
                          : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                      }`}
                    >
                      <span className="text-sm">{child.label}</span>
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
