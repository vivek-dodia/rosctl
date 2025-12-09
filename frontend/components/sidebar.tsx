"use client"

import { LayoutDashboard, Server, Settings2, Download, ChevronLeft, ChevronRight } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useState } from "react"

const navItems = [
  { icon: LayoutDashboard, label: "Dashboard", href: "/" },
  { icon: Server, label: "Devices", href: "/devices" },
  { icon: Settings2, label: "Bulk Config", href: "/bulk-config" },
  { icon: Download, label: "Firmware", href: "/firmware" },
]

export function Sidebar() {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)

  return (
    <aside
      className={`sticky top-20 h-[calc(100vh-6rem)] bg-card rounded-2xl hidden md:flex flex-col transition-all duration-300 ${collapsed ? "w-16" : "w-56"}`}
    >
      <nav className="flex flex-col gap-1 p-3 flex-1">
        {navItems.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all ${
                isActive
                  ? "bg-[#00B4E6]/10 text-[#00B4E6]"
                  : "text-muted-foreground hover:text-foreground hover:bg-secondary"
              }`}
            >
              <item.icon className="h-5 w-5 flex-shrink-0" />
              {!collapsed && <span className="text-sm font-medium">{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      <button
        onClick={() => setCollapsed(!collapsed)}
        className="m-3 p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors self-end"
      >
        {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
      </button>
    </aside>
  )
}
