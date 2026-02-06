"use client"

import { useEffect } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useTheme } from "next-themes"
import { ChevronRight, BookOpen, Rocket, Wifi, Server, Terminal, Database, Shield, Code, Moon, Sun, ScrollText } from "lucide-react"
import { cn } from "@/lib/utils"

const docsNav = [
  {
    title: "Getting Started",
    icon: Rocket,
    items: [
      { title: "Introduction", href: "/docs" },
      { title: "Installation", href: "/docs/getting-started/installation" },
      { title: "Quick Start", href: "/docs/getting-started/quick-start" },
    ],
  },
  {
    title: "Connection Modes",
    icon: Wifi,
    items: [
      { title: "Overview", href: "/docs/connection-modes" },
      { title: "Direct Mode", href: "/docs/connection-modes/direct" },
      { title: "MQTT Mode", href: "/docs/connection-modes/mqtt" },
      { title: "Container Agent", href: "/docs/connection-modes/container-agent" },
    ],
  },
  {
    title: "Features",
    icon: Server,
    items: [
      { title: "Device Management", href: "/docs/features/device-management" },
      { title: "Configuration Staging", href: "/docs/features/staging" },
      { title: "Sites", href: "/docs/features/sites" },
      { title: "Terminal Access", href: "/docs/features/terminal" },
      { title: "Configuration Backups", href: "/docs/features/backup" },
      { title: "Monitoring", href: "/docs/features/monitoring" },
      { title: "Performance", href: "/docs/features/performance" },
      { title: "Roles & Permissions", href: "/docs/features/permissions" },
      { title: "NetBox Integration", href: "/docs/features/netbox" },
      { title: "System Logs", href: "/docs/features/system-logs" },
    ],
  },
  {
    title: "API Reference",
    icon: Code,
    items: [
      { title: "Overview", href: "/docs/api" },
      { title: "Authentication", href: "/docs/api/authentication" },
      { title: "Devices", href: "/docs/api/devices" },
      { title: "Staging", href: "/docs/api/staging" },
      { title: "Sites", href: "/docs/api/sites" },
      { title: "Commands", href: "/docs/api/commands" },
      { title: "Backups", href: "/docs/api/backups" },
    ],
  },
]

function DocsSidebar() {
  const pathname = usePathname()

  return (
    <aside className="w-64 shrink-0 border-r border-border">
      <div className="sticky top-0 h-screen overflow-y-auto py-6 px-4">
        <Link href="/docs" className="flex items-center gap-2 mb-6 px-2">
          <BookOpen className="h-5 w-5" />
          <span className="font-semibold">Documentation</span>
        </Link>
        <nav className="space-y-6">
          {docsNav.map((section) => (
            <div key={section.title}>
              <div className="flex items-center gap-2 px-2 mb-2 text-sm font-medium text-muted-foreground">
                <section.icon className="h-4 w-4" />
                <span>{section.title}</span>
              </div>
              <ul className="space-y-1">
                {section.items.map((item) => {
                  const isActive = pathname === item.href
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "block px-2 py-1.5 text-sm rounded-md transition-colors",
                          isActive
                            ? "bg-secondary text-foreground font-medium"
                            : "text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                        )}
                      >
                        {item.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>
    </aside>
  )
}

export default function DocsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const { theme, setTheme } = useTheme()

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-border bg-background/95 backdrop-blur">
        <div className="flex items-center justify-between h-14 px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="text-xl font-bold tracking-tight">
              rosctl
            </Link>
            <nav className="hidden md:flex items-center gap-4 text-sm">
              <Link href="/docs" className="text-foreground font-medium">
                Docs
              </Link>
              <Link href="/login" className="text-muted-foreground hover:text-foreground transition-colors">
                Login
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors"
            >
              <Sun className="h-4 w-4 hidden dark:block" />
              <Moon className="h-4 w-4 block dark:hidden" />
            </button>
            <Link
              href="https://github.com/vivek-dodia/rosctl"
              target="_blank"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              GitHub
            </Link>
          </div>
        </div>
      </header>

      {/* Main content */}
      <div className="flex">
        <DocsSidebar />
        <main className="flex-1 min-w-0">
          <div className="max-w-3xl mx-auto px-8 py-12">
            {children}
          </div>
        </main>
      </div>
    </div>
  )
}
