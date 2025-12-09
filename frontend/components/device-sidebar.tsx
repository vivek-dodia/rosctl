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
  PanelLeft,
} from "lucide-react"
import { useState } from "react"
import { useSidebar } from "@/components/sidebar-provider"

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
  const { collapsed, toggle } = useSidebar()

  const toggleExpand = (id: string) => {
    if (expandedItems.includes(id)) {
      setExpandedItems(expandedItems.filter((i) => i !== id))
    } else {
      setExpandedItems([...expandedItems, id])
    }
  }

  return (
    <aside className={`sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col overflow-hidden transition-[width] duration-200 ease-out ${collapsed ? "w-14" : "w-44"}`}>
      {/* Toggle button at top */}
      <button
        onClick={toggle}
        className="m-1.5 p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors duration-150 flex items-center justify-center"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        <PanelLeft className={`h-5 w-5 transition-transform duration-200 ease-out ${collapsed ? "rotate-0" : "rotate-180"}`} />
      </button>

      <div className={`px-2.5 py-1.5 border-b border-border overflow-hidden transition-[opacity,height] duration-200 ease-out ${collapsed ? "opacity-0 h-0 py-0 border-b-0" : "opacity-100 h-auto"}`}>
        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Navigation</span>
      </div>

      <nav className="flex-1 overflow-y-auto p-1.5 no-scrollbar">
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
                  if (hasChildren && !collapsed) {
                    toggleExpand(item.id)
                  } else if (!hasChildren) {
                    onSectionChange(item.id)
                  } else if (collapsed && hasChildren && item.children) {
                    onSectionChange(item.children[0].id)
                  }
                }}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md transition-colors duration-150 text-left ${
                  isActive
                    ? "bg-foreground/10 text-foreground"
                    : isDisabled
                    ? "text-muted-foreground/50"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                } ${collapsed ? "justify-center" : ""}`}
              >
                <item.icon className="h-5 w-5 flex-shrink-0" />
                <span
                  className={`text-sm flex-1 whitespace-nowrap transition-[opacity,transform] duration-200 ease-out ${
                    collapsed ? "opacity-0 scale-95 w-0 overflow-hidden" : "opacity-100 scale-100"
                  }`}
                >
                  {item.label}
                </span>
                {!collapsed && isDisabled && (
                  <span className="text-[9px] bg-muted px-1 py-0.5 rounded text-muted-foreground/70 transition-opacity duration-200">Off</span>
                )}
                {!collapsed && hasChildren && (
                  <ChevronDown className={`h-3 w-3 transition-transform duration-200 ease-out ${isExpanded ? "rotate-0" : "-rotate-90"}`} />
                )}
              </button>

              <div
                className={`ml-4 flex flex-col overflow-hidden transition-[max-height,opacity] duration-200 ease-out ${
                  hasChildren && isExpanded && !collapsed ? "max-h-96 opacity-100 mt-0.5 mb-0.5" : "max-h-0 opacity-0"
                }`}
              >
                {item.children?.map((child) => (
                  <button
                    key={child.id}
                    onClick={() => onSectionChange(child.id)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-md transition-colors duration-150 text-left ${
                      activeSection === child.id
                        ? "bg-foreground/10 text-foreground"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary"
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
