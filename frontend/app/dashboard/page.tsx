"use client"

import { Suspense, useEffect, useState, useCallback, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { api, DashboardResponse } from "@/lib/api"
import { DEVICE_ROLES, type DeviceRole } from "@/lib/device-roles"
import {
  Loader2,
  RefreshCw,
  Server,
  Wifi,
  WifiOff,
  Cable,
  Radio,
  AlertTriangle,
  ArrowRight,
  Router as RouterIcon,
  Network,
  Antenna,
  Boxes,
  HelpCircle,
  Layers,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type RoleFilter = "all" | DeviceRole | "unassigned"

const ROLE_ICONS: Record<string, React.ElementType> = {
  all: Layers,
  router: RouterIcon,
  switch: Network,
  ap: Wifi,
  cpe: Antenna,
  other: Boxes,
  unassigned: HelpCircle,
}

/** Plural label for the filter chips and headings */
const ROLE_PLURAL: Record<string, string> = {
  all: "All devices",
  router: "Routers",
  switch: "Switches",
  ap: "Access Points",
  cpe: "CPEs",
  other: "Other",
  unassigned: "Unassigned",
}

const VALID_FILTERS = new Set<string>(["all", "unassigned", ...DEVICE_ROLES.map((r) => r.value)])

function DashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialRole = searchParams.get("role")
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(
    initialRole && VALID_FILTERS.has(initialRole) ? (initialRole as RoleFilter) : "all",
  )
  const [data, setData] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const fetchDashboard = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      const result = await api.getDashboard(roleFilter)
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch dashboard data")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [roleFilter])

  useEffect(() => {
    fetchDashboard()
  }, [fetchDashboard])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchDashboard(false)
  }

  const selectRole = (role: RoleFilter) => {
    setRoleFilter(role)
    // Keep the filter in the URL so refresh / back / sharing preserve it
    router.replace(role === "all" ? "/dashboard" : `/dashboard?role=${role}`)
  }

  const navigateToDevice = (deviceId: number) => {
    router.push(`/devices/${deviceId}`)
  }

  // Carry the active role into the devices list so drill-downs stay scoped
  const navigateToDevices = (status?: string) => {
    const params = new URLSearchParams()
    if (status) params.set("status", status)
    if (roleFilter !== "all") params.set("role", roleFilter)
    const qs = params.toString()
    router.push(qs ? `/devices?${qs}` : "/devices")
  }

  // Chips: All + every known role + Unassigned (only when some devices lack a role).
  // Counts come from role_counts, which the backend always returns fleet-wide.
  const chips = useMemo(() => {
    const counts = data?.stats.role_counts ?? {}
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    const list: { key: RoleFilter; label: string; count: number }[] = [
      { key: "all", label: ROLE_PLURAL.all, count: total },
      ...DEVICE_ROLES.map((r) => ({ key: r.value as RoleFilter, label: ROLE_PLURAL[r.value], count: counts[r.value] ?? 0 })),
    ]
    if ((counts.unassigned ?? 0) > 0) {
      list.push({ key: "unassigned", label: ROLE_PLURAL.unassigned, count: counts.unassigned })
    }
    return list
  }, [data])

  const scopeLabel = roleFilter === "all" ? "Fleet overview and status" : `${ROLE_PLURAL[roleFilter]} · fleet overview`
  const totalLabel = roleFilter === "all" ? "Total Devices" : `Total ${ROLE_PLURAL[roleFilter]}`

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">Dashboard</h1>
                  <div className="w-3 h-3 flex items-center justify-center">
                    <RefreshCw
                      className={cn(
                        "h-3 w-3 text-muted-foreground/50 transition-opacity duration-500",
                        refreshing ? "animate-spin opacity-100" : "opacity-0"
                      )}
                      style={{ animationDuration: "2s" }}
                    />
                  </div>
                </div>
                <p className="text-sm font-medium text-muted-foreground">{scopeLabel}</p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
                Refresh
              </Button>
            </div>

            {/* Role filter chips */}
            {data && (
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Device role">
                {chips.map((chip) => {
                  const Icon = ROLE_ICONS[chip.key] ?? Boxes
                  const active = roleFilter === chip.key
                  const empty = chip.count === 0 && chip.key !== "all"
                  return (
                    <button
                      key={chip.key}
                      role="tab"
                      aria-selected={active}
                      onClick={() => selectRole(chip.key)}
                      disabled={empty}
                      title={empty ? `No ${chip.label.toLowerCase()} yet` : undefined}
                      className={cn(
                        "inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm transition-colors",
                        active
                          ? "bg-foreground text-background border-foreground"
                          : "bg-card border-border text-foreground hover:bg-muted/30",
                        empty && "opacity-40 cursor-not-allowed hover:bg-card",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{chip.label}</span>
                      <span className={cn("text-xs tabular-nums", active ? "text-background/80" : "text-muted-foreground")}>
                        {chip.count}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-foreground" />
              </div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button
                  onClick={() => fetchDashboard()}
                  className="mt-4 text-sm text-foreground hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : data ? (
              <>
                {/* Stats Cards */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  {/* Total Devices (in scope) */}
                  <button
                    onClick={() => navigateToDevices()}
                    className="bg-card rounded-lg border border-border p-4 hover:bg-muted/20 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-muted">
                        <Server className="h-5 w-5 text-foreground" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">{totalLabel}</p>
                        <p className="text-2xl font-semibold">{data.stats.total_devices}</p>
                      </div>
                    </div>
                  </button>

                  {/* Online */}
                  <button
                    onClick={() => navigateToDevices("online")}
                    className="bg-card rounded-lg border border-border p-4 hover:bg-muted/20 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-muted">
                        <Wifi className="h-5 w-5 text-foreground" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Online</p>
                        <div className="flex items-baseline gap-2">
                          <p className="text-2xl font-semibold">{data.stats.online_count}</p>
                          <span className="text-sm text-muted-foreground">
                            {data.stats.online_percentage}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Offline */}
                  <button
                    onClick={() => navigateToDevices("offline")}
                    className="bg-card rounded-lg border border-border p-4 hover:bg-muted/20 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-muted">
                        <WifiOff className="h-5 w-5 text-foreground" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Offline</p>
                        <p className="text-2xl font-semibold">
                          {data.stats.offline_count}
                        </p>
                      </div>
                    </div>
                  </button>

                  {/* Needs Update */}
                  <div className="bg-card rounded-lg border border-border p-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-muted">
                        <AlertTriangle className="h-5 w-5 text-foreground" />
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">Needs Update</p>
                        <p className="text-2xl font-semibold">
                          {data.stats.devices_needing_update}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Second Row - Connection Modes */}
                <div className="grid gap-4 md:grid-cols-2">
                  {/* Direct Mode */}
                  <div className="bg-card rounded-lg border border-border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-muted">
                          <Cable className="h-5 w-5 text-foreground" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Direct Mode</p>
                          <p className="text-xl font-semibold">{data.stats.direct_mode_count}</p>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {data.stats.total_devices > 0
                          ? Math.round((data.stats.direct_mode_count / data.stats.total_devices) * 100)
                          : 0}%
                      </p>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-foreground/60 transition-all"
                        style={{
                          width: `${data.stats.total_devices > 0
                            ? (data.stats.direct_mode_count / data.stats.total_devices) * 100
                            : 0}%`
                        }}
                      />
                    </div>
                  </div>

                  {/* Agent Mode */}
                  <div className="bg-card rounded-lg border border-border p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-muted">
                          <Radio className="h-5 w-5 text-foreground" />
                        </div>
                        <div>
                          <p className="text-sm text-muted-foreground">Agent Mode</p>
                          <p className="text-xl font-semibold">{data.stats.agent_mode_count}</p>
                        </div>
                      </div>
                      <p className="text-sm text-muted-foreground">
                        {data.stats.total_devices > 0
                          ? Math.round((data.stats.agent_mode_count / data.stats.total_devices) * 100)
                          : 0}%
                      </p>
                    </div>
                    <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                      <div
                        className="h-full bg-foreground/60 transition-all"
                        style={{
                          width: `${data.stats.total_devices > 0
                            ? (data.stats.agent_mode_count / data.stats.total_devices) * 100
                            : 0}%`
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Firmware Info */}
                {(data.stats.latest_stable_version || data.stats.latest_lts_version) && (
                  <div className="bg-card rounded-lg border border-border p-4 space-y-3">
                    <h3 className="text-sm font-medium">Latest RouterOS Versions</h3>
                    <div className="flex gap-6">
                      {data.stats.latest_stable_version && (
                        <div>
                          <p className="text-xs text-muted-foreground">Stable</p>
                          <p className="text-lg font-mono">{data.stats.latest_stable_version}</p>
                        </div>
                      )}
                      {data.stats.latest_lts_version && (
                        <div>
                          <p className="text-xs text-muted-foreground">Long-term</p>
                          <p className="text-lg font-mono">{data.stats.latest_lts_version}</p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Outdated Devices List */}
                {data.outdated_devices.length > 0 && (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <div className="p-4 border-b border-border bg-muted/30">
                      <h3 className="text-sm font-medium">Devices Needing Updates</h3>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {data.outdated_devices.length} device{data.outdated_devices.length !== 1 ? "s" : ""} running outdated firmware
                        {roleFilter !== "all" && ` (${ROLE_PLURAL[roleFilter].toLowerCase()} only)`}
                      </p>
                    </div>
                    <div className="divide-y divide-border">
                      {data.outdated_devices.slice(0, 10).map((device) => {
                        const Icon = (device.role && ROLE_ICONS[device.role]) || Server
                        return (
                          <button
                            key={device.id}
                            onClick={() => navigateToDevice(device.id)}
                            className="w-full p-3 flex items-center justify-between hover:bg-muted/20 transition-colors text-left"
                          >
                            <div className="flex items-center gap-3">
                              <div className="p-1.5 rounded bg-muted">
                                <Icon className="h-4 w-4 text-muted-foreground" />
                              </div>
                              <div>
                                <p className="text-sm font-medium">
                                  {device.name || device.identity || `Device ${device.id}`}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  <span className="font-mono">{device.current_version}</span>
                                  <span className="mx-2">→</span>
                                  <span className="font-mono">{device.latest_version}</span>
                                </p>
                              </div>
                            </div>
                            <ArrowRight className="h-4 w-4 text-muted-foreground" />
                          </button>
                        )
                      })}
                      {data.outdated_devices.length > 10 && (
                        <div className="p-3 text-center bg-muted/20">
                          <button
                            onClick={() => navigateToDevices()}
                            className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                          >
                            +{data.outdated_devices.length - 10} more devices →
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Empty State */}
                {data.stats.total_devices === 0 && (
                  <div className="bg-card rounded-lg border border-border p-6 text-center">
                    <Server className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h3 className="text-lg font-medium mb-2">
                      {roleFilter === "all" ? "No devices yet" : `No ${ROLE_PLURAL[roleFilter].toLowerCase()} yet`}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      {roleFilter === "all"
                        ? "Add your first RouterOS device to get started"
                        : "Devices get a role automatically from their model, or set one in Edit Device"}
                    </p>
                    <Button variant="outline" onClick={() => router.push("/devices")}>
                      Go to Devices
                    </Button>
                  </div>
                )}
              </>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  )
}

// useSearchParams() must sit under a Suspense boundary for static prerendering (same pattern as /devices)
export default function DashboardPage() {
  return (
    <Suspense fallback={
      <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
        <Header />
        <div className="h-full overflow-y-auto no-scrollbar">
          <main className="flex gap-4 p-4 pt-14 min-h-full">
            <Sidebar />
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-foreground" />
            </div>
          </main>
        </div>
      </div>
    }>
      <DashboardContent />
    </Suspense>
  )
}
