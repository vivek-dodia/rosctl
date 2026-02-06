import Link from "next/link"
import { ArrowRight, Rocket, Wifi, Server, Code, Activity, LayoutDashboard, ScrollText, GitPullRequest, Database, Zap } from "lucide-react"

export default function DocsPage() {
  return (
    <div className="space-y-12">
      {/* Header */}
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Introduction</h1>
        <p className="text-xl text-muted-foreground">
          Welcome to rosctl - the fleet management controller for RouterOS devices.
        </p>
      </div>

      {/* Overview */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">What is rosctl?</h2>
        <p className="text-muted-foreground leading-7">
          rosctl is a centralized management platform for MikroTik RouterBoards. It provides a unified
          interface to monitor, configure, and manage your entire fleet of RouterOS devices from a
          single web application.
        </p>
        <p className="text-muted-foreground leading-7">
          Whether you're managing a handful of routers or hundreds of devices across multiple locations,
          rosctl simplifies fleet management with real-time monitoring, remote terminal access,
          automated backups, and more.
        </p>
      </div>

      {/* Features */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Key Features</h2>
        <ul className="space-y-3 text-muted-foreground">
          <li>
            <span className="text-foreground font-medium">Multi-mode connectivity</span> — Connect via Direct API, MQTT broker, or Container Agent
          </li>
          <li>
            <span className="text-foreground font-medium">Real-time monitoring</span> — Track device status, resource usage, and network metrics
          </li>
          <li>
            <span className="text-foreground font-medium">Background health checks</span> — SNMP monitoring for direct-mode, agent timeout detection
          </li>
          <li>
            <span className="text-foreground font-medium">Sites</span> — Organize devices by physical location or logical grouping
          </li>
          <li>
            <span className="text-foreground font-medium">Remote terminal</span> — Execute commands directly on any device via SSH
          </li>
          <li>
            <span className="text-foreground font-medium">Backup management</span> — Automated and manual configuration backups with GitHub sync
          </li>
          <li>
            <span className="text-foreground font-medium">Configuration management</span> — CRUD operations for VLANs, bridges, firewall rules with safety guards
          </li>
          <li>
            <span className="text-foreground font-medium">Configuration staging</span> — Review and approve changes before execution on critical devices
          </li>
          <li>
            <span className="text-foreground font-medium">Dashboard</span> — Fleet overview with device counts, status, and firmware updates
          </li>
          <li>
            <span className="text-foreground font-medium">Saved credentials</span> — Store reusable credential sets for quick device onboarding
          </li>
          <li>
            <span className="text-foreground font-medium">System logs</span> — Track connection errors, health check failures, and system events
          </li>
          <li>
            <span className="text-foreground font-medium">NetBox integration</span> — Import devices from NetBox DCIM with automatic sync and credential assignment
          </li>
          <li>
            <span className="text-foreground font-medium">MAC vendor lookup</span> — Identify device manufacturers with hover tooltips showing vendor info from IEEE OUI database
          </li>
          <li>
            <span className="text-foreground font-medium">VPN support</span> — View and manage WireGuard, IPsec, ZeroTier, L2TP, and PPP configurations
          </li>
          <li>
            <span className="text-foreground font-medium">Smart API caching</span> — Request deduplication and tiered caching for faster UI interactions
          </li>
          <li>
            <span className="text-foreground font-medium">Permission sets</span> — Granular action-based permissions beyond roles for controlled write access
          </li>
          <li>
            <span className="text-foreground font-medium">Inline interface editing</span> — Edit interface comments and PVID directly from the interfaces table
          </li>
        </ul>
      </div>

      {/* Quick links */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Started</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Link
            href="/docs/getting-started/installation"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Rocket className="h-5 w-5" />
              <span className="font-medium">Installation</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Set up rosctl using Docker Compose
            </p>
          </Link>

          <Link
            href="/dashboard"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <LayoutDashboard className="h-5 w-5" />
              <span className="font-medium">Dashboard</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              View fleet overview, status, and firmware updates
            </p>
          </Link>

          <Link
            href="/docs/connection-modes"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Wifi className="h-5 w-5" />
              <span className="font-medium">Connection Modes</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Learn about Direct, MQTT, and Container modes
            </p>
          </Link>

          <Link
            href="/docs/features/device-management"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5" />
              <span className="font-medium">Device Management</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Add, configure, and manage your RouterBoards
            </p>
          </Link>

          <Link
            href="/docs/api"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Code className="h-5 w-5" />
              <span className="font-medium">API Reference</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Integrate with the rosctl REST API
            </p>
          </Link>

          <Link
            href="/docs/features/monitoring"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5" />
              <span className="font-medium">Monitoring</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Configure SNMP health checks and agent monitoring
            </p>
          </Link>

          <Link
            href="/docs/features/system-logs"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <ScrollText className="h-5 w-5" />
              <span className="font-medium">System Logs</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              View connection errors and system events
            </p>
          </Link>

          <Link
            href="/docs/features/staging"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <GitPullRequest className="h-5 w-5" />
              <span className="font-medium">Configuration Staging</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Review and approve changes before execution
            </p>
          </Link>

          <Link
            href="/docs/features/netbox"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5" />
              <span className="font-medium">NetBox Integration</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Import devices from NetBox DCIM
            </p>
          </Link>

          <Link
            href="/docs/features/performance"
            className="group flex flex-col gap-2 p-4 border border-border rounded-lg hover:border-foreground/20 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Zap className="h-5 w-5" />
              <span className="font-medium">Performance</span>
              <ArrowRight className="h-4 w-4 ml-auto opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
            <p className="text-sm text-muted-foreground">
              Smart API caching and request optimization
            </p>
          </Link>
        </div>
      </div>
    </div>
  )
}
