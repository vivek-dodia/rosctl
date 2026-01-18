import Link from "next/link"
import { ArrowRight, Rocket, Wifi, Server, Code, Activity, LayoutDashboard } from "lucide-react"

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
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Multi-mode connectivity</span>
            - Connect via Direct API, MQTT broker, or Container Agent
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Real-time monitoring</span>
            - Track device status, resource usage, and network metrics with live updates
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Background health checks</span>
            - SNMP-based monitoring for direct-mode devices, agent timeout detection
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Sites</span>
            - Organize devices by physical location or logical grouping
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Remote terminal</span>
            - Execute commands directly on any device
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Backup management</span>
            - Automated and manual configuration backups
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Dashboard</span>
            - Fleet overview with device counts, online/offline status, and firmware updates
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Fleet overview</span>
            - Device list with status, health indicators, and firmware tracking
          </li>
          <li className="flex items-start gap-3">
            <span className="text-foreground font-medium">Saved credentials</span>
            - Store reusable credential sets for quick device onboarding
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
        </div>
      </div>
    </div>
  )
}
