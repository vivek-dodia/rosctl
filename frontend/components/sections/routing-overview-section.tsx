"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Route, Network, Filter, Table, Radio, ArrowRight, Waypoints, GitBranch } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface BgpConnection {
  _index?: string
  name?: string
  as?: string
  remote_address?: string
  remote_as?: string
  local_address?: string
  state?: string
  prefix_count?: string
  updates_sent?: string
  updates_received?: string
  uptime?: string
  disabled?: string
}

interface OspfNeighbor {
  _index?: string
  instance?: string
  router_id?: string
  address?: string
  interface?: string
  state?: string
  state_changes?: string
  db_summaries?: string
  ls_requests?: string
  ls_retransmits?: string
}

interface RoutingTable {
  _index?: string
  name?: string
  fib?: string
  dynamic?: string
}

interface RoutingFilter {
  _index?: string
  chain?: string
  rule?: string
  disabled?: string
  comment?: string
}

interface BfdSession {
  _index?: string
  interface?: string
  "remote-address"?: string
  state?: string
  uptime?: string
  "desired-tx-interval"?: string
  "actual-tx-interval"?: string
  "required-min-rx"?: string
  "remote-min-rx"?: string
  multiplier?: string
  "remote-multiplier"?: string
}

interface MplsInterface {
  _index?: string
  interface?: string
  mpls_mtu?: string
  disabled?: string
}

interface PimInterface {
  _index?: string
  interface?: string
  address?: string
  priority?: string
  "hello-period"?: string
  disabled?: string
}

interface RoutingOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "bgp" | "ospf" | "bfd" | "tables" | "filters" | "mpls" | "pim"

export function RoutingOverviewSection({ deviceId, onNavigate }: RoutingOverviewSectionProps) {
  const [bgpConnections, setBgpConnections] = useState<BgpConnection[]>([])
  const [ospfNeighbors, setOspfNeighbors] = useState<OspfNeighbor[]>([])
  const [tables, setTables] = useState<RoutingTable[]>([])
  const [filters, setFilters] = useState<RoutingFilter[]>([])
  const [bfdSessions, setBfdSessions] = useState<BfdSession[]>([])
  const [mplsInterfaces, setMplsInterfaces] = useState<MplsInterface[]>([])
  const [pimInterfaces, setPimInterfaces] = useState<PimInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      // Fetch all routing data in parallel
      const [bgpResult, ospfResult, tablesResult, filtersResult, bfdResult, mplsResult, pimResult] = await Promise.all([
        api.executeCommand(deviceId, "/routing/bgp/connection/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/routing/ospf/neighbor/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/routing/table/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/routing/filter/rule/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/routing/bfd/session/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/mpls/interface/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/routing/pimsm/interface/print").catch(() => ({ success: false, data: [] })),
      ])

      setBgpConnections(bgpResult.success && bgpResult.data ? bgpResult.data as BgpConnection[] : [])
      setOspfNeighbors(ospfResult.success && ospfResult.data ? ospfResult.data as OspfNeighbor[] : [])
      setTables(tablesResult.success && tablesResult.data ? tablesResult.data as RoutingTable[] : [])
      setFilters(filtersResult.success && filtersResult.data ? filtersResult.data as RoutingFilter[] : [])
      setBfdSessions(bfdResult.success && bfdResult.data ? bfdResult.data as BfdSession[] : [])
      setMplsInterfaces(mplsResult.success && mplsResult.data ? mplsResult.data as MplsInterface[] : [])
      setPimInterfaces(pimResult.success && pimResult.data ? pimResult.data as PimInterface[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routing data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAllData(false),
  })

  useEffect(() => {
    fetchAllData(true)
  }, [fetchAllData])

  // Calculate stats
  const bgpEstablished = bgpConnections.filter(c => c.state === "established").length
  const bgpDown = bgpConnections.filter(c => c.state !== "established").length
  const ospfFull = ospfNeighbors.filter(n => n.state === "Full").length
  const ospfOther = ospfNeighbors.filter(n => n.state !== "Full").length
  const bfdUp = bfdSessions.filter(s => s.state === "up").length
  const bfdDown = bfdSessions.filter(s => s.state !== "up").length
  const filtersEnabled = filters.filter(f => f.disabled !== "true").length
  const filtersDisabled = filters.filter(f => f.disabled === "true").length
  const mplsEnabled = mplsInterfaces.filter(i => i.disabled !== "true").length
  const pimEnabled = pimInterfaces.filter(i => i.disabled !== "true").length

  const getBgpStateColor = (state: string | undefined) => {
    switch (state) {
      case "established": return "bg-secondary text-foreground"
      case "openconfirm": return "bg-secondary text-muted-foreground"
      case "opensent": return "bg-secondary text-muted-foreground"
      case "connect": return "bg-secondary text-muted-foreground"
      case "active": return "bg-secondary text-muted-foreground"
      case "idle": return "bg-destructive/10 text-destructive"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const getOspfStateColor = (state: string | undefined) => {
    switch (state) {
      case "Full": return "bg-secondary text-foreground"
      case "2-Way": return "bg-secondary text-muted-foreground"
      case "ExStart": return "bg-secondary text-muted-foreground"
      case "Exchange": return "bg-secondary text-muted-foreground"
      case "Loading": return "bg-secondary text-muted-foreground"
      case "Init": return "bg-secondary text-muted-foreground"
      case "Down": return "bg-destructive/10 text-destructive"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const getBfdStateColor = (state: string | undefined) => {
    switch (state) {
      case "up": return "bg-secondary text-foreground"
      case "init": return "bg-secondary text-muted-foreground"
      case "down": return "bg-destructive/10 text-destructive"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Route },
    { id: "bgp", label: "BGP", icon: Network },
    { id: "ospf", label: "OSPF", icon: Route },
    { id: "bfd", label: "BFD", icon: Radio },
    { id: "tables", label: "Tables", icon: Table },
    { id: "filters", label: "Filters", icon: Filter },
    { id: "mpls", label: "MPLS", icon: Waypoints },
    { id: "pim", label: "PIM", icon: GitBranch },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Routing Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          onClick={() => setActiveTab("bgp")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "bgp" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${bgpConnections.length > 0 && bgpEstablished > 0 ? "bg-foreground" : bgpConnections.length > 0 ? "bg-amber-500" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">BGP</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {bgpEstablished}/{bgpConnections.length}
          </div>
          <div className="text-xs text-muted-foreground mt-1">established</div>
        </button>

        <button
          onClick={() => setActiveTab("ospf")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ospf" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${ospfNeighbors.length > 0 && ospfFull > 0 ? "bg-foreground" : ospfNeighbors.length > 0 ? "bg-amber-500" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">OSPF</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {ospfFull}/{ospfNeighbors.length}
          </div>
          <div className="text-xs text-muted-foreground mt-1">full adjacency</div>
        </button>

        <button
          onClick={() => setActiveTab("bfd")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "bfd" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${bfdSessions.length > 0 && bfdUp > 0 ? "bg-foreground" : bfdSessions.length > 0 ? "bg-amber-500" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">BFD</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {bfdUp}/{bfdSessions.length}
          </div>
          <div className="text-xs text-muted-foreground mt-1">sessions up</div>
        </button>

        <button
          onClick={() => setActiveTab("tables")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "tables" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${tables.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Tables</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {tables.length}
          </div>
          <div className="text-xs text-muted-foreground mt-1">routing tables</div>
        </button>

        <button
          onClick={() => setActiveTab("filters")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "filters" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${filters.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Filters</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {filtersEnabled}
          </div>
          <div className="text-xs text-muted-foreground mt-1">active rules</div>
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {(activeTab === "all" || activeTab === "bgp") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">BGP Sessions</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("routing-bgp")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {bgpConnections.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Network className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No BGP connections configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Remote</th>
                    <th className="p-3 text-left font-medium">Remote AS</th>
                    <th className="p-3 text-left font-medium">State</th>
                    <th className="p-3 text-left font-medium">Prefixes</th>
                    <th className="p-3 text-left font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {bgpConnections.slice(0, activeTab === "all" ? 3 : undefined).map((conn, idx) => (
                    <tr
                      key={`${conn.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        conn.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{conn.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{conn.remote_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          AS{conn.remote_as || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getBgpStateColor(conn.state)}`}>
                          {conn.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-foreground">{conn.prefix_count || "0"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{conn.uptime || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && bgpConnections.length > 3 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("bgp")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{bgpConnections.length - 3} more sessions
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {(activeTab === "all" || activeTab === "ospf") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">OSPF Neighbors</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("routing-ospf")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {ospfNeighbors.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Route className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No OSPF neighbors</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Router ID</th>
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">State</th>
                    <th className="p-3 text-left font-medium">Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {ospfNeighbors.slice(0, activeTab === "all" ? 3 : undefined).map((neighbor, idx) => (
                    <tr
                      key={`${neighbor.router_id}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <code className="text-sm text-foreground">{neighbor.router_id || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{neighbor.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{neighbor.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getOspfStateColor(neighbor.state)}`}>
                          {neighbor.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{neighbor.state_changes || "0"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && ospfNeighbors.length > 3 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("ospf")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{ospfNeighbors.length - 3} more neighbors
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {(activeTab === "all" || activeTab === "bfd") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">BFD Sessions</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bfd")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {bfdSessions.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Radio className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No BFD sessions configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Remote Address</th>
                    <th className="p-3 text-left font-medium">State</th>
                    <th className="p-3 text-left font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {bfdSessions.slice(0, activeTab === "all" ? 3 : undefined).map((session, idx) => (
                    <tr
                      key={`${session.interface}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm text-foreground">{session.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{session["remote-address"] || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getBfdStateColor(session.state)}`}>
                          {session.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{session.uptime || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && bfdSessions.length > 3 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("bfd")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{bfdSessions.length - 3} more sessions
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === "tables" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Routing Tables</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("routing-tables")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {tables.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Table className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No routing tables configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">FIB</th>
                    <th className="p-3 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((table, idx) => (
                    <tr
                      key={`${table.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{table.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{table.fib || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          table.dynamic === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {table.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "filters" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Routing Filters</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("routing-filters")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {filters.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Filter className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No routing filters configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Chain</th>
                    <th className="p-3 text-left font-medium">Rule</th>
                    <th className="p-3 text-left font-medium">Status</th>
                    <th className="p-3 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {filters.map((filter, idx) => (
                    <tr
                      key={`${filter.chain}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        filter.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {filter.chain || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{filter.rule || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          filter.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {filter.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground truncate max-w-48 block">
                          {filter.comment || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "mpls" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">MPLS Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("mpls")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {mplsInterfaces.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Waypoints className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No MPLS interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">MPLS MTU</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {mplsInterfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{iface.mpls_mtu || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {activeTab === "pim" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">PIM Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("pim")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {pimInterfaces.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <GitBranch className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No PIM interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Priority</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {pimInterfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{iface.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{iface.priority || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
