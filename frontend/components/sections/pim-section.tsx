"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Radio, Network, Users, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface PimInterface {
  _index?: string
  interface?: string
  priority?: string
  hello_delay?: string
  join_prune_interval?: string
  propagation_delay?: string
  override_interval?: string
  dr_address?: string
  igmp_proxy?: string
  disabled?: string
}

interface PimNeighbor {
  _index?: string
  interface?: string
  address?: string
  priority?: string
  uptime?: string
  expires?: string
}

interface PimSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interfaces" | "neighbors"

export function PimSection({ deviceId }: PimSectionProps) {
  const [interfaces, setInterfaces] = useState<PimInterface[]>([])
  const [neighbors, setNeighbors] = useState<PimNeighbor[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interfaces")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interfaces") {
        const result = await api.executeCommand(deviceId, "/routing/pim/interface/print")
        if (result.success && result.data) {
          setInterfaces(result.data as PimInterface[])
        } else {
          setInterfaces([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/routing/pim/neighbor/print")
        if (result.success && result.data) {
          setNeighbors(result.data as PimNeighbor[])
        } else {
          setNeighbors([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch PIM data")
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
          PIM ({activeTab === "interfaces" ? interfaces.length : neighbors.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("interfaces")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "interfaces" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Interfaces
        </button>
        <button
          onClick={() => setActiveTab("neighbors")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "neighbors" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Neighbors ({neighbors.length})
        </button>
      </div>

      {activeTab === "interfaces" ? (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Radio className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No PIM interfaces configured</p>
            <p className="text-sm mt-2">PIM enables multicast routing in complex networks</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Priority</th>
                    <th className="p-4 text-left font-medium">DR Address</th>
                    <th className="p-4 text-left font-medium">Hello Delay</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.priority || "1"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{iface.dr_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.hello_delay || "5s"}</span>
                      </td>
                      <td className="p-4">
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
          </div>
        )
      ) : (
        neighbors.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No PIM neighbors discovered</p>
            <p className="text-sm mt-2">Active PIM neighbors will appear here</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Priority</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                    <th className="p-4 text-left font-medium">Expires</th>
                  </tr>
                </thead>
                <tbody>
                  {neighbors.map((neighbor, idx) => (
                    <tr key={`${neighbor.address}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{neighbor.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.priority || "1"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.uptime || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{neighbor.expires || "-"}</span>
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
