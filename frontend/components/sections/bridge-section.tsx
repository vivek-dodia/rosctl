"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Layers, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface BridgeData {
  _index?: string
  name?: string
  mtu?: string
  actual_mtu?: string
  l2mtu?: string
  mac_address?: string
  arp?: string
  protocol_mode?: string
  fast_forward?: string
  igmp_snooping?: string
  auto_mac?: string
  ageing_time?: string
  admin_mac?: string
  running?: string
  disabled?: string
}

interface BridgePortData {
  _index?: string
  interface?: string
  bridge?: string
  priority?: string
  path_cost?: string
  horizon?: string
  edge?: string
  point_to_point?: string
  hw?: string
  auto_isolate?: string
  inactive?: string
  disabled?: string
}

interface BridgeSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "bridges" | "ports"

export function BridgeSection({ deviceId, refreshKey }: BridgeSectionProps) {
  const [bridges, setBridges] = useState<BridgeData[]>([])
  const [ports, setPorts] = useState<BridgePortData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("bridges")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredBridges = bridges.filter(bridge => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      bridge.name?.toLowerCase().includes(query) ||
      bridge.mac_address?.toLowerCase().includes(query) ||
      bridge.protocol_mode?.toLowerCase().includes(query)
    )
  })

  const filteredPorts = ports.filter(port => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      port.interface?.toLowerCase().includes(query) ||
      port.bridge?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "bridges") {
        const result = await api.executeCommand(deviceId, "/interface/bridge/print detail")
        if (result.success && result.data) {
          setBridges(result.data as BridgeData[])
        } else {
          setError(result.error || "Failed to fetch bridges")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/bridge/port/print detail")
        if (result.success && result.data) {
          setPorts(result.data as BridgePortData[])
        } else {
          setError(result.error || "Failed to fetch bridge ports")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge data")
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

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(activeTab, false)
    }
  }, [refreshKey, fetchData, activeTab])

  const isRunning = (bridge: BridgeData) => bridge.running === "true"
  const isDisabled = (item: BridgeData | BridgePortData) => item.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchData()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Bridge ({activeTab === "bridges" ? filteredBridges.length : filteredPorts.length}{searchQuery && ` of ${activeTab === "bridges" ? bridges.length : ports.length}`})
        </h2>
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("bridges")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "bridges" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Bridges
        </button>
        <button
          onClick={() => setActiveTab("ports")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "ports" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Ports
        </button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === "bridges" ? (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Protocol Mode</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">IGMP Snooping</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredBridges.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? `No bridges match "${searchQuery}"` : "No bridges configured"}
                    </td>
                  </tr>
                ) : (
                  filteredBridges.map((bridge, idx) => (
                    <tr
                      key={`${bridge.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(bridge) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{bridge._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Layers className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{bridge.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{bridge.mac_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{bridge.protocol_mode || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{bridge.actual_mtu || bridge.mtu || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            bridge.igmp_snooping === "true"
                              ? "bg-secondary text-foreground"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {bridge.igmp_snooping === "true" ? "Enabled" : "Disabled"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            isDisabled(bridge)
                              ? "bg-secondary text-muted-foreground"
                              : isRunning(bridge)
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {isDisabled(bridge) ? "disabled" : isRunning(bridge) ? "running" : "down"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">Bridge</th>
                  <th className="p-4 text-left font-medium">Priority</th>
                  <th className="p-4 text-left font-medium">Path Cost</th>
                  <th className="p-4 text-left font-medium">Edge</th>
                  <th className="p-4 text-left font-medium">HW Offload</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredPorts.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? `No ports match "${searchQuery}"` : "No bridge ports configured"}
                    </td>
                  </tr>
                ) : (
                  filteredPorts.map((port, idx) => (
                    <tr
                      key={`${port.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(port) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{port.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{port.bridge || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port.priority || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port.path_cost || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port.edge || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            port.hw === "true"
                              ? "bg-secondary text-foreground"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {port.hw === "true" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            isDisabled(port)
                              ? "bg-secondary text-muted-foreground"
                              : port.inactive === "true"
                              ? "bg-secondary text-muted-foreground"
                              : "bg-secondary text-foreground"
                          }`}
                        >
                          {isDisabled(port) ? "disabled" : port.inactive === "true" ? "inactive" : "active"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
