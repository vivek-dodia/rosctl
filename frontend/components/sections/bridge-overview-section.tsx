"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Layers, Cable, Network, ArrowRight, Filter, Server } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface BridgeData {
  ".id"?: string
  name?: string
  mtu?: string
  mac_address?: string
  protocol_mode?: string
  running?: string
  disabled?: string
}

interface BridgePortData {
  ".id"?: string
  interface?: string
  bridge?: string
  pvid?: string
  hw?: string
  inactive?: string
  disabled?: string
}

interface BridgeVlanData {
  ".id"?: string
  bridge?: string
  vlan_ids?: string
  tagged?: string
  untagged?: string
  disabled?: string
}

interface BridgeHostData {
  ".id"?: string
  bridge?: string
  interface?: string
  mac_address?: string
  on_interface?: string
  age?: string
  local?: string
  dynamic?: string
  external?: string
}

interface BridgeFilterData {
  ".id"?: string
  chain?: string
  action?: string
  in_bridge?: string
  out_bridge?: string
  disabled?: string
}

interface BridgeOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "bridges" | "ports" | "vlans" | "hosts" | "filters"

export function BridgeOverviewSection({ deviceId, onNavigate }: BridgeOverviewSectionProps) {
  const [bridges, setBridges] = useState<BridgeData[]>([])
  const [ports, setPorts] = useState<BridgePortData[]>([])
  const [vlans, setVlans] = useState<BridgeVlanData[]>([])
  const [hosts, setHosts] = useState<BridgeHostData[]>([])
  const [filters, setFilters] = useState<BridgeFilterData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [bridgeResult, portResult, vlanResult, hostResult, filterResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/bridge/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/port/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/vlan/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/host/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/filter/print").catch(() => ({ success: false, data: [] })),
      ])

      setBridges(bridgeResult.success && bridgeResult.data ? bridgeResult.data as BridgeData[] : [])
      setPorts(portResult.success && portResult.data ? portResult.data as BridgePortData[] : [])
      setVlans(vlanResult.success && vlanResult.data ? vlanResult.data as BridgeVlanData[] : [])
      setHosts(hostResult.success && hostResult.data ? hostResult.data as BridgeHostData[] : [])
      setFilters(filterResult.success && filterResult.data ? filterResult.data as BridgeFilterData[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge data")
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
  const bridgeCount = bridges.filter(b => b.disabled !== "true").length
  const runningBridges = bridges.filter(b => b.running === "true").length
  const portCount = ports.filter(p => p.disabled !== "true").length
  const hwOffloadedPorts = ports.filter(p => p.hw === "true" || p.hw === "yes").length
  const vlanCount = vlans.filter(v => v.disabled !== "true").length
  const hostCount = hosts.length
  const dynamicHosts = hosts.filter(h => h.dynamic === "true").length
  const filterCount = filters.filter(f => f.disabled !== "true").length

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

  // Check if bridge functionality exists
  if (bridges.length === 0 && ports.length === 0) {
    return (
      <div className="bg-card rounded-lg p-8 text-center">
        <Layers className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
        <h3 className="text-lg font-medium text-foreground mb-2">No Bridges Configured</h3>
        <p className="text-sm text-muted-foreground">
          This device does not have any bridge interfaces configured.
        </p>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Layers },
    { id: "bridges", label: "Bridges", icon: Layers },
    { id: "ports", label: "Ports", icon: Cable },
    { id: "vlans", label: "VLANs", icon: Network },
    { id: "hosts", label: "Hosts", icon: Server },
    { id: "filters", label: "Filters", icon: Filter },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Bridge Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          onClick={() => onNavigate?.("bridge")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "bridges" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${runningBridges > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Bridges</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{bridgeCount}</div>
          <div className="text-xs text-muted-foreground mt-1">{runningBridges} running</div>
        </button>

        <button
          onClick={() => onNavigate?.("bridge-ports")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ports" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${portCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Ports</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{portCount}</div>
          <div className="text-xs text-muted-foreground mt-1">{hwOffloadedPorts} HW offloaded</div>
        </button>

        <button
          onClick={() => onNavigate?.("bridge-vlans")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "vlans" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${vlanCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">VLANs</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{vlanCount}</div>
          <div className="text-xs text-muted-foreground mt-1">VLAN entries</div>
        </button>

        <button
          onClick={() => onNavigate?.("bridge-hosts")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "hosts" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${hostCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Hosts</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{hostCount}</div>
          <div className="text-xs text-muted-foreground mt-1">{dynamicHosts} dynamic</div>
        </button>

        <button
          onClick={() => onNavigate?.("bridge-filters")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "filters" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${filterCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Filters</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{filterCount}</div>
          <div className="text-xs text-muted-foreground mt-1">filter rules</div>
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

      {/* Bridges Section */}
      {(activeTab === "all" || activeTab === "bridges") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridges</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {bridges.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Layers className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bridges configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">MTU</th>
                    <th className="p-3 text-left font-medium">Protocol</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bridges.slice(0, 5).map((bridge, idx) => (
                    <tr
                      key={`bridge-${bridge.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{bridge.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        {bridge.mac_address ? (
                          <MacAddress mac={bridge.mac_address} className="text-muted-foreground" />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{bridge.mtu || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{bridge.protocol_mode || "none"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${bridge.running === "true" ? "text-foreground" : "text-muted-foreground"}`}>
                          {bridge.disabled === "true" ? "Disabled" : bridge.running === "true" ? "Running" : "Stopped"}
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

      {/* Ports Section */}
      {(activeTab === "all" || activeTab === "ports") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridge Ports</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge-ports")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {ports.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Cable className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bridge ports configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Bridge</th>
                    <th className="p-3 text-left font-medium">PVID</th>
                    <th className="p-3 text-left font-medium">HW</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ports.slice(0, 5).map((port, idx) => (
                    <tr
                      key={`port-${port.interface}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{port.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.pvid || "1"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${port.hw === "true" || port.hw === "yes" ? "text-foreground" : "text-muted-foreground"}`}>
                          {port.hw === "true" || port.hw === "yes" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${port.disabled === "true" || port.inactive === "true" ? "text-muted-foreground" : "text-foreground"}`}>
                          {port.disabled === "true" ? "Disabled" : port.inactive === "true" ? "Inactive" : "Active"}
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

      {/* VLANs Section */}
      {(activeTab === "all" || activeTab === "vlans") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridge VLANs</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge-vlans")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {vlans.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Network className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bridge VLANs configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Bridge</th>
                    <th className="p-3 text-left font-medium">VLAN IDs</th>
                    <th className="p-3 text-left font-medium">Tagged</th>
                    <th className="p-3 text-left font-medium">Untagged</th>
                  </tr>
                </thead>
                <tbody>
                  {vlans.slice(0, 5).map((vlan, idx) => (
                    <tr
                      key={`vlan-${vlan.bridge}-${vlan.vlan_ids}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{vlan.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{vlan.vlan_ids || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground truncate max-w-[200px] block">{vlan.tagged || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground truncate max-w-[200px] block">{vlan.untagged || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Hosts Section */}
      {(activeTab === "all" || activeTab === "hosts") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridge Hosts (MAC Table)</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge-hosts")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {hosts.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Server className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No hosts in MAC table</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Bridge</th>
                    <th className="p-3 text-left font-medium">Age</th>
                    <th className="p-3 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {hosts.slice(0, 5).map((host, idx) => (
                    <tr
                      key={`host-${host.mac_address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        {host.mac_address ? (
                          <MacAddress mac={host.mac_address} className="font-medium text-foreground" />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.on_interface || host.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.age || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${host.local === "true" ? "text-foreground" : "text-muted-foreground"}`}>
                          {host.local === "true" ? "Local" : host.dynamic === "true" ? "Dynamic" : "Static"}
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

      {/* Filters Section */}
      {(activeTab === "all" || activeTab === "filters") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridge Filters</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge-filters")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {filters.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Filter className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bridge filters configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Chain</th>
                    <th className="p-3 text-left font-medium">Action</th>
                    <th className="p-3 text-left font-medium">In Bridge</th>
                    <th className="p-3 text-left font-medium">Out Bridge</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filters.slice(0, 5).map((filter, idx) => (
                    <tr
                      key={`filter-${filter.chain}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{filter.chain || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${filter.action === "drop" ? "text-red-500" : filter.action === "accept" ? "text-green-500" : "text-muted-foreground"}`}>
                          {filter.action || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{filter.in_bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{filter.out_bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${filter.disabled === "true" ? "text-muted-foreground" : "text-foreground"}`}>
                          {filter.disabled === "true" ? "Disabled" : "Enabled"}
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
