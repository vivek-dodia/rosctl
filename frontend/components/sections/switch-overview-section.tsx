"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cpu, Cable, Network, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SwitchChip {
  _index?: string
  name?: string
  type?: string
  "cpu-port"?: string
  "port-count"?: string
}

interface SwitchPort {
  _index?: string
  name?: string
  switch?: string
  vlan_mode?: string
  vlan_header?: string
  default_vlan_id?: string
}

interface SwitchVlan {
  _index?: string
  switch?: string
  vlan_id?: string
  ports?: string
  disabled?: string
}

interface SwitchOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "chip" | "ports" | "vlans"

export function SwitchOverviewSection({ deviceId, onNavigate }: SwitchOverviewSectionProps) {
  const [chips, setChips] = useState<SwitchChip[]>([])
  const [ports, setPorts] = useState<SwitchPort[]>([])
  const [vlans, setVlans] = useState<SwitchVlan[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [chipResult, portResult, vlanResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/ethernet/switch/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/ethernet/switch/port/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/ethernet/switch/vlan/print").catch(() => ({ success: false, data: [] })),
      ])

      setChips(chipResult.success && chipResult.data ? chipResult.data as SwitchChip[] : [])
      setPorts(portResult.success && portResult.data ? portResult.data as SwitchPort[] : [])
      setVlans(vlanResult.success && vlanResult.data ? vlanResult.data as SwitchVlan[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch switch data")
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
  const chipCount = chips.length
  const portCount = ports.length
  const vlanCount = vlans.filter(v => v.disabled !== "true").length
  const uniqueVlanIds = [...new Set(vlans.filter(v => v.disabled !== "true").map(v => v.vlan_id))]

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

  // Check if switch chip functionality exists
  if (chips.length === 0 && ports.length === 0 && vlans.length === 0) {
    return (
      <div className="bg-card rounded-lg p-8 text-center">
        <Cpu className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
        <h3 className="text-lg font-medium text-foreground mb-2">No Switch Chip Detected</h3>
        <p className="text-sm text-muted-foreground">
          This device does not have hardware switch chip functionality or it is not supported.
        </p>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Cpu },
    { id: "chip", label: "Switch Chip", icon: Cpu },
    { id: "ports", label: "Ports", icon: Cable },
    { id: "vlans", label: "VLANs", icon: Network },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Switch Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <button
          onClick={() => setActiveTab("chip")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "chip" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${chipCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Switch Chips</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{chipCount}</div>
          <div className="text-xs text-muted-foreground mt-1">{chips[0]?.type || "hardware switches"}</div>
        </button>

        <button
          onClick={() => setActiveTab("ports")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ports" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${portCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Switch Ports</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{portCount}</div>
          <div className="text-xs text-muted-foreground mt-1">physical ports</div>
        </button>

        <button
          onClick={() => setActiveTab("vlans")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "vlans" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${vlanCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Switch VLANs</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{uniqueVlanIds.length}</div>
          <div className="text-xs text-muted-foreground mt-1">{vlanCount} VLAN entries</div>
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

      {/* Switch Chip Section */}
      {(activeTab === "all" || activeTab === "chip") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Switch Chips</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("switch-chip")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {chips.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Cpu className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No switch chips detected</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Type</th>
                    <th className="p-3 text-left font-medium">CPU Port</th>
                    <th className="p-3 text-left font-medium">Port Count</th>
                  </tr>
                </thead>
                <tbody>
                  {chips.map((chip, idx) => (
                    <tr
                      key={`chip-${chip.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{chip.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{chip.type || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{chip["cpu-port"] || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-foreground">{chip["port-count"] || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Switch Ports Section */}
      {(activeTab === "all" || activeTab === "ports") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Switch Ports</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("switch-port")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {ports.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Cable className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No switch ports configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Port</th>
                    <th className="p-3 text-left font-medium">Switch</th>
                    <th className="p-3 text-left font-medium">VLAN Mode</th>
                    <th className="p-3 text-left font-medium">Default VLAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ports.slice(0, activeTab === "all" ? 8 : undefined).map((port, idx) => (
                    <tr
                      key={`port-${port.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{port.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.switch || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          port.vlan_mode === "secure" || port.vlan_mode === "check"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {port.vlan_mode || "disabled"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.default_vlan_id || "1"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && ports.length > 8 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("ports")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{ports.length - 8} more ports
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Switch VLANs Section */}
      {(activeTab === "all" || activeTab === "vlans") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Switch VLANs</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("switch-vlan")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {vlans.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Network className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No switch VLANs configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">VLAN ID</th>
                    <th className="p-3 text-left font-medium">Switch</th>
                    <th className="p-3 text-left font-medium">Ports</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {vlans.slice(0, activeTab === "all" ? 5 : undefined).map((vlan, idx) => (
                    <tr
                      key={`vlan-${vlan.vlan_id}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        vlan.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{vlan.vlan_id || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{vlan.switch || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{vlan.ports || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          vlan.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {vlan.disabled === "true" ? "Disabled" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && vlans.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("vlans")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{vlans.length - 5} more VLANs
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
