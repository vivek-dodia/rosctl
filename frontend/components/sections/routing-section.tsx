"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Route, Network, Filter, Table } from "lucide-react"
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

interface RoutingSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "bgp" | "ospf" | "tables" | "filters"

export function RoutingSection({ deviceId }: RoutingSectionProps) {
  const [bgpConnections, setBgpConnections] = useState<BgpConnection[]>([])
  const [ospfNeighbors, setOspfNeighbors] = useState<OspfNeighbor[]>([])
  const [tables, setTables] = useState<RoutingTable[]>([])
  const [filters, setFilters] = useState<RoutingFilter[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("bgp")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "bgp") {
        const result = await api.executeCommand(deviceId, "/routing/bgp/connection/print")
        if (result.success && result.data) {
          setBgpConnections(result.data as BgpConnection[])
        } else {
          // BGP might not be configured, that's okay
          setBgpConnections([])
        }
      } else if (tab === "ospf") {
        const result = await api.executeCommand(deviceId, "/routing/ospf/neighbor/print")
        if (result.success && result.data) {
          setOspfNeighbors(result.data as OspfNeighbor[])
        } else {
          setOspfNeighbors([])
        }
      } else if (tab === "tables") {
        const result = await api.executeCommand(deviceId, "/routing/table/print")
        if (result.success && result.data) {
          setTables(result.data as RoutingTable[])
        } else {
          setTables([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/routing/filter/rule/print")
        if (result.success && result.data) {
          setFilters(result.data as RoutingFilter[])
        } else {
          setFilters([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routing data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const getCurrentCount = () => {
    switch (activeTab) {
      case "bgp": return bgpConnections.length
      case "ospf": return ospfNeighbors.length
      case "tables": return tables.length
      case "filters": return filters.length
    }
  }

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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Routing ({getCurrentCount()})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("bgp")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "bgp" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          BGP
        </button>
        <button
          onClick={() => setActiveTab("ospf")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "ospf" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Route className="h-4 w-4" />
          OSPF
        </button>
        <button
          onClick={() => setActiveTab("tables")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "tables" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Table className="h-4 w-4" />
          Tables
        </button>
        <button
          onClick={() => setActiveTab("filters")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "filters" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Filter className="h-4 w-4" />
          Filters
        </button>
      </div>

      {activeTab === "bgp" && (
        bgpConnections.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No BGP connections configured</p>
            <p className="text-sm mt-2">BGP is used for inter-domain routing</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Remote</th>
                    <th className="p-4 text-left font-medium">Remote AS</th>
                    <th className="p-4 text-left font-medium">State</th>
                    <th className="p-4 text-left font-medium">Prefixes</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {bgpConnections.map((conn, idx) => (
                    <tr
                      key={`${conn.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        conn.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{conn._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{conn.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{conn.remote_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          AS{conn.remote_as || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getBgpStateColor(conn.state)}`}>
                          {conn.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{conn.prefix_count || "0"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{conn.uptime || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "ospf" && (
        ospfNeighbors.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Route className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No OSPF neighbors</p>
            <p className="text-sm mt-2">OSPF is used for intra-domain routing</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Router ID</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">State</th>
                    <th className="p-4 text-left font-medium">Changes</th>
                  </tr>
                </thead>
                <tbody>
                  {ospfNeighbors.map((neighbor, idx) => (
                    <tr
                      key={`${neighbor.router_id}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{neighbor.router_id || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{neighbor.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getOspfStateColor(neighbor.state)}`}>
                          {neighbor.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.state_changes || "0"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "tables" && (
        tables.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Table className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No routing tables configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">FIB</th>
                    <th className="p-4 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {tables.map((table, idx) => (
                    <tr
                      key={`${table.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{table._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{table.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{table.fib || "-"}</span>
                      </td>
                      <td className="p-4">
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
          </div>
        )
      )}

      {activeTab === "filters" && (
        filters.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Filter className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No routing filters configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Chain</th>
                    <th className="p-4 text-left font-medium">Rule</th>
                    <th className="p-4 text-left font-medium">Status</th>
                    <th className="p-4 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {filters.map((filter, idx) => (
                    <tr
                      key={`${filter.chain}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        filter.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{filter._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {filter.chain || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{filter.rule || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          filter.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {filter.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground truncate max-w-48 block">
                          {filter.comment || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
