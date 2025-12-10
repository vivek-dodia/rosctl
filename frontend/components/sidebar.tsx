"use client"

import { Server, Settings2, Download, PanelLeft } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useSidebar } from "@/components/sidebar-provider"

const navItems = [
  { icon: Server, label: "Devices", href: "/" },
  { icon: Settings2, label: "Bulk Config", href: "/bulk-config" },
  { icon: Download, label: "Firmware", href: "/firmware" },
]

export function Sidebar() {
  const pathname = usePathname()
  const { collapsed, toggle } = useSidebar()

  return (
    <aside
      className={`sticky top-14 h-[calc(100vh-4.5rem)] bg-card rounded-lg hidden md:flex flex-col transition-[width] duration-200 ease-out ${collapsed ? "w-14" : "w-44"}`}
    >
      <nav className="flex flex-col gap-1 p-1.5 flex-1 overflow-hidden">
        {/* Toggle button */}
        <button
          onClick={toggle}
          className={`w-full flex items-center py-2 rounded-md transition-colors duration-150 text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02] ${collapsed ? "justify-center" : "gap-2.5 px-2.5"}`}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          <PanelLeft className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ease-out ${collapsed ? "rotate-0" : "rotate-180"}`} />
        </button>
        {navItems.map((item) => {
          const isActive = pathname === item.href
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center py-2 rounded-md transition-colors duration-150 ${
                isActive
                  ? "bg-foreground/[0.03] text-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-foreground/[0.02]"
              } ${collapsed ? "justify-center" : "gap-2.5 px-2.5"}`}
            >
              <item.icon className="h-5 w-5 flex-shrink-0" />
              <span
                className={`text-sm font-medium whitespace-nowrap transition-[opacity,transform] duration-200 ease-out ${
                  collapsed ? "opacity-0 scale-95 w-0" : "opacity-100 scale-100"
                }`}
              >
                {item.label}
              </span>
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}
