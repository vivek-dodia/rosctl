"use client"

import { Suspense, useEffect, useState, useCallback, useMemo } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import Link from "next/link"
import { api, type BusiestAp, type BusiestUplink, type DashboardResponse, type OobFleetUsage, type PoeFleetStats, type SupportSummary, type UplinkFleetStats, type WifiFleetStats } from "@/lib/api"
import { formatBps } from "@/lib/router-view"
import { formatBytes } from "@/lib/lte-health"
import { formatWatts } from "@/lib/poe"
import { roleFilterLabel, sortRoleFilterValues } from "@/lib/device-roles"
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
  Phone,
  PhoneMissed,
  Ticket,
  Layers,
  Users,
  Activity,
  TrendingUp, Clock, Zap, Plug } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

// "all", "unassigned", or a display role exactly as the backend reports it (a NetBox role name, or a
// normalized class for devices without one)
type RoleFilter = string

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
// Roles are the NetBox role names as-is; only the two pseudo-filters get their own text
const ROLE_PLURAL: Record<string, string> = {
  all: "All devices",
  unassigned: "No NetBox role",
}

/** Heading text for a filter: plural for the normalized classes, the NetBox role name as-is otherwise */
function roleHeading(filter: RoleFilter): string {
  return ROLE_PLURAL[filter] ?? roleFilterLabel(filter)
}

function DashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialRole = searchParams.get("role")
  const [roleFilter, setRoleFilter] = useState<RoleFilter>(initialRole && initialRole.length <= 100 ? initialRole : "all")
  const [data, setData] = useState<DashboardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  // WiFi usage for the selected role; only shown when that role actually contains access points
  const [wifiStats, setWifiStats] = useState<WifiFleetStats | null>(null)
  // Uplink traffic for the selected role; only shown when that role contains routers or switches
  const [uplinkStats, setUplinkStats] = useState<UplinkFleetStats | null>(null)
  const [oobUsage, setOobUsage] = useState<OobFleetUsage | null>(null)
  const [poeStats, setPoeStats] = useState<PoeFleetStats | null>(null)
  // The support desk's day; shown with "All devices" once there are calls or tickets
  const [support, setSupport] = useState<SupportSummary | null>(null)

  const fetchDashboard = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      const result = await api.getDashboard(roleFilter)
      api.getSupportSummary().then(setSupport).catch(() => setSupport(null))
      if (roleFilter === "all") {
        setWifiStats(null)
        setUplinkStats(null)
        setOobUsage(null)
        setPoeStats(null)
      } else {
        // Secondary figures: a failure here must not take the dashboard down
        api.getWifiFleetStats(roleFilter).then(setWifiStats).catch(() => setWifiStats(null))
        api.getUplinkFleetStats(roleFilter).then(setUplinkStats).catch(() => setUplinkStats(null))
        api.getOobFleetUsage(roleFilter).then(setOobUsage).catch(() => setOobUsage(null))
        api.getPoeFleetStats(roleFilter).then(setPoeStats).catch(() => setPoeStats(null))
      }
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

  // Chips: All + every display role present in the fleet (exact NetBox role names, counts desc),
  // Unassigned last. Counts come from role_counts, which the backend always returns fleet-wide.
  const chips = useMemo(() => {
    const counts = data?.stats.role_counts ?? {}
    const total = Object.values(counts).reduce((a, b) => a + b, 0)
    const list: { key: RoleFilter; label: string; count: number }[] = [
      { key: "all", label: ROLE_PLURAL.all, count: total },
      ...sortRoleFilterValues(counts).map((key) => ({ key, label: roleHeading(key), count: counts[key] })),
    ]
    // Keep a selected role visible even if it has just dropped to zero devices
    if (roleFilter !== "all" && !list.some((c) => c.key === roleFilter)) {
      list.push({ key: roleFilter, label: roleHeading(roleFilter), count: 0 })
    }
    return list
  }, [data, roleFilter])

  const scopeLabel = roleFilter === "all" ? "Fleet overview and status" : `${roleHeading(roleFilter)} · fleet overview`
  const totalLabel = roleFilter === "all" ? "Total Devices" : `Total ${roleHeading(roleFilter)}`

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
                        <div className="flex items-baseline gap-2">
                          <p className="text-2xl font-semibold">{data.stats.total_devices}</p>
                          {data.stats.inactive_count > 0 && (
                            <span
                              className="text-sm text-muted-foreground"
                              title="Planned, decommissioning or otherwise not active in NetBox. Not counted as online or offline."
                            >
                              {data.stats.inactive_count} not in service
                            </span>
                          )}
                        </div>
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

                {/* WiFi usage, when the selected role is made of access points */}
                {roleFilter !== "all" && wifiStats && wifiStats.ap_count > 0 && (
                  <WifiUsageRow stats={wifiStats} />
                )}

                {/* Uplink traffic, when the selected role is made of routers or switches */}
                {roleFilter !== "all" && uplinkStats && uplinkStats.kind && (
                  <UplinkUsageRow stats={uplinkStats} />
                )}

                {/* PoE, when devices of the selected role have PoE-out ports */}
                {roleFilter !== "all" && poeStats && poeStats.device_count > 0 && (
                  <PoeUsageRow stats={poeStats} />
                )}

                {/* LTE data, when the selected role is made of out-of-band devices */}
                {roleFilter !== "all" && oobUsage && oobUsage.device_count > 0 && (
                  <OobUsageRow usage={oobUsage} />
                )}

                {roleFilter === "all" && support && (support.calls_last_day > 0 || support.callbacks > 0 || support.waiting_numbers > 0 || support.open_tickets > 0) && (
                  <SupportRow support={support} />
                )}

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
                        {roleFilter !== "all" && ` (${roleHeading(roleFilter)} only)`}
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
                      {roleFilter === "all" ? "No devices yet" : `No ${roleHeading(roleFilter)} devices yet`}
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
function BusiestApLine({ label, ap }: { label: string; ap: BusiestAp | null }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      {ap ? (
        <span className="min-w-0 text-right truncate">
          <Link href={`/devices/${ap.device_id}`} className="text-foreground hover:underline">{ap.name}</Link>
          <span className="text-muted-foreground"> · peak {ap.peak_clients}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">no clients seen</span>
      )}
    </div>
  )
}

/** People served by the access points in scope: now, over a day, over a week, and the busiest AP. */
function WifiUsageRow({ stats }: { stats: WifiFleetStats }) {
  const tiles = [
    { label: "Connected now", value: stats.connected_now, sub: `${stats.aps_reporting} of ${stats.ap_count} access points reporting` },
    { label: "People connected, last 24 hours", value: stats.unique_24h, sub: "distinct client devices" },
    { label: "People connected, last 7 days", value: stats.unique_7d, sub: "distinct client devices" },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-lg border border-border p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-muted">
              <Users className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground truncate">{tile.label}</p>
              <p className="text-2xl font-semibold tabular-nums">{tile.value.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground truncate">{tile.sub}</p>
            </div>
          </div>
        </div>
      ))}
      <div className="bg-card rounded-lg border border-border p-4 flex flex-col justify-center gap-2">
        <p className="text-sm text-muted-foreground">Busiest access point</p>
        <BusiestApLine label="24 hours" ap={stats.busiest_24h} />
        <BusiestApLine label="7 days" ap={stats.busiest_7d} />
      </div>
    </div>
  )
}

function BusiestUplinkLine({ label, device }: { label: string; device: BusiestUplink | null }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground shrink-0">{label}</span>
      {device ? (
        <span className="min-w-0 text-right truncate">
          <Link href={`/devices/${device.device_id}`} className="text-foreground hover:underline">{device.name}</Link>
          <span className="text-muted-foreground"> · {formatBytes(device.bytes)}</span>
        </span>
      ) : (
        <span className="text-muted-foreground">no traffic measured</span>
      )}
    </div>
  )
}

/** Traffic on the uplinks of the routers or switches in scope, the DHCP clients behind them, and the busiest one. */
function UplinkUsageRow({ stats }: { stats: UplinkFleetStats }) {
  const isRouter = stats.kind === "router"
  const plural = isRouter ? "routers" : "switches"
  const rate = (rx: number | null, tx: number | null) => (rx === null && tx === null ? "–" : `↓ ${formatBps(rx ?? 0)}`)
  const upload = (tx: number | null) => (tx === null ? "no samples yet" : `↑ ${formatBps(tx)}`)
  const tiles = [
    {
      icon: Activity,
      label: "Traffic now",
      value: stats.reporting > 0 ? rate(stats.rx_bps_now, stats.tx_bps_now) : "–",
      sub: `${stats.reporting > 0 ? `${upload(stats.tx_bps_now)} · ` : ""}${stats.reporting} of ${stats.device_count} reporting`,
      title: `Download and upload added up across the uplinks of these ${plural}`,
    },
    {
      icon: TrendingUp,
      label: "Peak traffic, last 24 hours",
      value: rate(stats.rx_peak_24h, stats.tx_peak_24h),
      sub: `${upload(stats.tx_peak_24h)}${stats.rx_peak_7d !== null ? ` · 7 days ↓ ${formatBps(stats.rx_peak_7d)}` : ""}`,
      title: "The highest total across the uplinks in one collection interval",
    },
    isRouter
      ? {
          icon: Users,
          label: "Customers served",
          value: stats.clients.toLocaleString(),
          sub: `active DHCP leases at ${stats.client_sites ?? 0} site${stats.client_sites === 1 ? "" : "s"}`,
          title: "Active Kea leases in the prefixes of the sites these routers are at",
        }
      : {
          icon: Users,
          label: "Devices behind these switches",
          value: stats.clients.toLocaleString(),
          sub: `active DHCP leases on ${(stats.client_ports ?? 0).toLocaleString()} port${stats.client_ports === 1 ? "" : "s"}`,
          title: "Active Kea leases relayed through these switches (DHCP option 82)",
        },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-lg border border-border p-4" title={tile.title}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-muted">
              <tile.icon className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground truncate">{tile.label}</p>
              <p className="text-2xl font-semibold tabular-nums truncate">{tile.value}</p>
              <p className="text-xs text-muted-foreground truncate">{tile.sub}</p>
            </div>
          </div>
        </div>
      ))}
      <div className="bg-card rounded-lg border border-border p-4 flex flex-col justify-center gap-2" title="By data carried on its uplink, download and upload together">
        <p className="text-sm text-muted-foreground">Busiest {isRouter ? "router" : "switch"}</p>
        <BusiestUplinkLine label="24 hours" device={stats.busiest_24h} />
        <BusiestUplinkLine label="7 days" device={stats.busiest_7d} />
      </div>
    </div>
  )
}

/** The support desk's day: calls, callers to ring back, numbers to place, tickets. Each tile opens its list. */
function SupportRow({ support }: { support: SupportSummary }) {
  const busy = support.busy_properties
  const tiles = [
    {
      href: "/calls?days=1", icon: Phone, label: "Calls, last 24 hours", value: support.calls_last_day.toLocaleString(),
      sub: busy.length > 0 ? `busy: ${busy.slice(0, 2).join(", ")}${busy.length > 2 ? ` +${busy.length - 2}` : ""}` : `${support.missed_last_day.toLocaleString()} not answered`,
      warn: busy.length > 0, title: busy.length > 0 ? "Properties well above their usual day" : undefined,
    },
    {
      href: "/calls?state=callbacks", icon: PhoneMissed, label: "Waiting for a call back", value: support.callbacks.toLocaleString(),
      sub: "did not get through in the last 7 days", warn: false, title: undefined,
    },
    {
      href: "/calls?state=needs_unit", icon: HelpCircle, label: "Numbers needing a unit", value: support.waiting_numbers.toLocaleString(),
      sub: `${support.suggested_numbers.toLocaleString()} with a unit suggested`, warn: false, title: undefined,
    },
    {
      href: "/tickets", icon: Ticket, label: "Open tickets", value: support.open_tickets.toLocaleString(),
      sub: `${support.unassigned_tickets.toLocaleString()} with nobody on ${support.unassigned_tickets === 1 ? "it" : "them"}`, warn: false, title: undefined,
    },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <Link key={tile.label} href={tile.href} className="bg-card rounded-lg border border-border p-4 hover:bg-muted/20 transition-colors" title={tile.title}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-muted">
              <tile.icon className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground truncate">{tile.label}</p>
              <p className="text-2xl font-semibold tabular-nums truncate">{tile.value}</p>
              <p className={`text-xs truncate ${tile.warn ? "text-amber-600 dark:text-amber-500" : "text-muted-foreground"}`}>{tile.sub}</p>
            </div>
          </div>
        </Link>
      ))}
    </div>
  )
}

/** PoE power and port state of the devices of the selected role. */
function PoeUsageRow({ stats }: { stats: PoeFleetStats }) {
  const live = stats.reporting > 0
  const tiles = [
    {
      icon: Zap,
      label: "PoE power now",
      value: live ? formatWatts(stats.watts_now) : "–",
      sub: `${stats.reporting} of ${stats.device_count} reporting`,
      title: "Power drawn by the powered ports, added up across these devices",
    },
    {
      icon: TrendingUp,
      label: "Peak PoE power, last 24 hours",
      value: formatWatts(stats.watts_peak_24h),
      sub: stats.watts_peak_7d !== null ? `7 days ${formatWatts(stats.watts_peak_7d)}` : "no samples yet",
      title: "The highest total across these devices in one collection interval",
    },
    {
      icon: Plug,
      label: "Ports powered",
      value: live ? `${stats.ports_powered.toLocaleString()} of ${stats.ports.toLocaleString()}` : "–",
      sub: live ? `${(stats.ports - stats.ports_powered).toLocaleString()} PoE port${stats.ports - stats.ports_powered === 1 ? "" : "s"} not delivering power` : "no recent reading",
      title: "PoE-out ports delivering power right now, of all PoE-out ports on these devices",
    },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-lg border border-border p-4" title={tile.title}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-muted">
              <tile.icon className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground truncate">{tile.label}</p>
              <p className="text-2xl font-semibold tabular-nums truncate">{tile.value}</p>
              <p className="text-xs text-muted-foreground truncate">{tile.sub}</p>
            </div>
          </div>
        </div>
      ))}
      {stats.ports_fault > 0 ? (
        <div className="bg-card rounded-lg border border-red-500/30 p-4 flex flex-col justify-center gap-1" title="Ports reporting a short circuit, overload or another PoE fault">
          <p className="text-sm text-red-600 dark:text-red-400 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" />{stats.ports_fault} PoE port{stats.ports_fault === 1 ? "" : "s"} in fault
          </p>
          {stats.faulted.slice(0, 3).map((device) => (
            <div key={device.device_id} className="flex items-baseline justify-between gap-2 min-w-0">
              <Link href={`/devices/${device.device_id}?view=simple`} className="text-sm font-medium hover:underline truncate">{device.name}</Link>
              <span className="text-xs text-muted-foreground tabular-nums shrink-0">{device.ports_fault} port{device.ports_fault === 1 ? "" : "s"}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-lg border border-border p-4 flex flex-col justify-center gap-1" title="The device delivering the most PoE power right now">
          <p className="text-sm text-muted-foreground">Drawing the most</p>
          {stats.highest ? (
            <>
              <Link href={`/devices/${stats.highest.device_id}?view=simple`} className="text-sm font-medium hover:underline truncate">{stats.highest.name}</Link>
              <p className="text-xs text-muted-foreground tabular-nums">{formatWatts(stats.highest.watts)} · no ports in fault</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">–</p>
          )}
        </div>
      )}
    </div>
  )
}

/** LTE data used by the out-of-band devices of the selected role. */
function OobUsageRow({ usage }: { usage: OobFleetUsage }) {
  const monthName = usage.month ? new Date(`${usage.month}-01T00:00:00Z`).toLocaleString(undefined, { month: "long", timeZone: "UTC" }) : "this month"
  const tiles = [
    {
      icon: Activity,
      label: `LTE data used in ${monthName}`,
      value: usage.reporting > 0 ? formatBytes(usage.month_bytes) : "–",
      sub: `${usage.reporting} of ${usage.device_count} reporting`,
      title: "Download and upload over LTE, added up across these devices",
    },
    {
      icon: TrendingUp,
      label: "On pace for",
      value: usage.projected_bytes !== null ? formatBytes(usage.projected_bytes) : "–",
      sub: usage.projected_bytes !== null ? "by the end of the month" : "not enough data yet",
      title: "This month's usage carried forward at the same rate",
    },
    {
      icon: Clock,
      label: "Last month",
      value: usage.last_month_bytes !== null ? formatBytes(usage.last_month_bytes) : "–",
      sub: usage.last_month_bytes !== null ? "LTE data, all of the month" : "nothing recorded",
      title: "LTE data these devices used over the whole of last month",
    },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-lg border border-border p-4" title={tile.title}>
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-muted">
              <tile.icon className="h-5 w-5 text-foreground" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground truncate">{tile.label}</p>
              <p className="text-2xl font-semibold tabular-nums truncate">{tile.value}</p>
              <p className="text-xs text-muted-foreground truncate">{tile.sub}</p>
            </div>
          </div>
        </div>
      ))}
      <div className="bg-card rounded-lg border border-border p-4 flex flex-col justify-center gap-1" title="The device that used the most LTE data this month">
        <p className="text-sm text-muted-foreground">Heaviest user</p>
        {usage.heaviest ? (
          <>
            <Link href={`/devices/${usage.heaviest.device_id}`} className="text-sm font-medium hover:underline truncate">{usage.heaviest.name}</Link>
            <p className="text-xs text-muted-foreground tabular-nums">{formatBytes(usage.heaviest.bytes)} this month</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">–</p>
        )}
      </div>
    </div>
  )
}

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
