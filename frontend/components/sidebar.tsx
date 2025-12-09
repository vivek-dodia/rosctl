"use client"

import { LayoutDashboard, Server, Settings2, Download, PanelLeftClose, PanelLeft } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useSidebar } from "@/components/sidebar-provider"

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/" },
  { icon: Server, label: "Devices", href: "/devices" },
  { icon: Settings2, label: "Bulk Config", href: "/bulk-config" },
  { icon: Download, label: "Firmware", href: "/firmware" },
]

export function Sidebar() {
  const pathname = usePathname()
  const { collapsed, toggle } = useSidebar()

  return (
    <aside
      className={`sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col transition-all duration-300 ${collapsed ? "w-14" : "w-44"}`}
    >
      {/* Toggle button at top */}
      <button
        onClick={toggle}
        className="m-1.5 p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors flex items-center justify-center"
        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
      >
        {collapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
      </button>

      <nav className="flex flex-col gap-1 p-1.5 flex-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-md transition-all ${
                isActive
                  ? "bg-[#00B4E6]/10 text-[#00B4E6]"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              } ${collapsed ? "justify-center" : ""}`}
            >
              <item.icon className="h-5 w-5 flex-shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
