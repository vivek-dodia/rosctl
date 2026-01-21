"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cpu, Network, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SwitchChip {
  _index?: string
  name?: string
  type?: string
  cpu_flow_control?: string
  mirror_source?: string
  mirror_target?: string
  mirror_egress_target?: string
}

interface SwitchPort {
  _index?: string
  name?: string
  switch?: string
  vlan_mode?: string
  vlan_header?: string
  default_vlan_id?: string
  disabled?: string
}

interface SwitchVlan {
  _index?: string
  switch?: string
  vlan_id?: string
  ports?: string
  disabled?: string
}

interface SwitchSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "chip" | "port" | "vlan"

export function SwitchSection({ deviceId }: SwitchSectionProps) {
  const [chips, setChips] = useState<SwitchChip[]>([])
  const [ports, setPorts] = useState<SwitchPort[]>([])
  const [vlans, setVlans] = useState<SwitchVlan[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("chip")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "chip") {
        const result = await api.executeCommand(deviceId, "/interface/ethernet/switch/print")
        if (result.success && result.data) {
          setChips(result.data as SwitchChip[])
        } else {
          setChips([])
        }
      } else if (tab === "port") {
        const result = await api.executeCommand(deviceId, "/interface/ethernet/switch/port/print")
        if (result.success && result.data) {
          setPorts(result.data as SwitchPort[])
        } else {
          setPorts([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/ethernet/switch/vlan/print")
        if (result.success && result.data) {
          setVlans(result.data as SwitchVlan[])
        } else {
          setVlans([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch switch data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const getCurrentCount = () => {
    switch (activeTab) {
      case "chip": return chips.length
      case "port": return ports.length
      case "vlan": return vlans.length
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
          Switch ({getCurrentCount()})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("chip")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "chip" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Cpu className="h-4 w-4" />
          Switch Chip
        </button>
        <button
          onClick={() => setActiveTab("port")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "port" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Ports
        </button>
        <button
          onClick={() => setActiveTab("vlan")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "vlan" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Zap className="h-4 w-4" />
          VLANs
        </button>
      </div>

      {activeTab === "chip" && (
        chips.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Cpu className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No switch chip found</p>
            <p className="text-sm mt-2">This device may not have hardware switching capabilities</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Type</th>
                    <th className="p-4 text-left font-medium">CPU Flow Control</th>
                    <th className="p-4 text-left font-medium">Mirror Source</th>
                    <th className="p-4 text-left font-medium">Mirror Target</th>
                  </tr>
                </thead>
                <tbody>
                  {chips.map((chip, idx) => (
                    <tr key={`${chip.name}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{chip._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Cpu className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{chip.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {chip.type || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{chip.cpu_flow_control || "off"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{chip.mirror_source || "none"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{chip.mirror_target || "none"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "port" && (
        ports.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No switch ports configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Switch</th>
                    <th className="p-4 text-left font-medium">VLAN Mode</th>
                    <th className="p-4 text-left font-medium">VLAN Header</th>
                    <th className="p-4 text-left font-medium">Default VLAN</th>
                  </tr>
                </thead>
                <tbody>
                  {ports.map((port, idx) => (
                    <tr
                      key={`${port.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        port.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{port.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port.switch || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {port.vlan_mode || "disabled"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{port.vlan_header || "leave-as-is"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{port.default_vlan_id || "1"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "vlan" && (
        vlans.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Zap className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No switch VLANs configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">VLAN ID</th>
                    <th className="p-4 text-left font-medium">Switch</th>
                    <th className="p-4 text-left font-medium">Ports</th>
                  </tr>
                </thead>
                <tbody>
                  {vlans.map((vlan, idx) => (
                    <tr
                      key={`${vlan.vlan_id}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        vlan.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{vlan._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {vlan.vlan_id || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{vlan.switch || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{vlan.ports || "-"}</span>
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
