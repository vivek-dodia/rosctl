"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Database, Hash } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface IpPool {
  _index?: string
  name?: string
  ranges?: string
  next_pool?: string
  comment?: string
}

interface IpPoolUsed {
  _index?: string
  pool?: string
  address?: string
  owner?: string
  info?: string
}

interface IpPoolsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "pools" | "used"

export function IpPoolsSection({ deviceId }: IpPoolsSectionProps) {
  const [pools, setPools] = useState<IpPool[]>([])
  const [used, setUsed] = useState<IpPoolUsed[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("pools")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "pools") {
        const result = await api.executeCommand(deviceId, "/ip/pool/print")
        if (result.success && result.data) {
          setPools(result.data as IpPool[])
        } else {
          setPools([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/pool/used/print")
        if (result.success && result.data) {
          setUsed(result.data as IpPoolUsed[])
        } else {
          setUsed([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IP pools")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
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
          IP Pools ({activeTab === "pools" ? pools.length : used.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("pools")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "pools" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Database className="h-4 w-4" />
          Pools
        </button>
        <button
          onClick={() => setActiveTab("used")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "used" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Hash className="h-4 w-4" />
          Used ({used.length})
        </button>
      </div>

      {activeTab === "pools" ? (
        pools.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Database className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No IP pools configured</p>
            <p className="text-sm mt-2">IP pools provide address ranges for DHCP, VPN, and Hotspot</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Ranges</th>
                    <th className="p-4 text-left font-medium">Next Pool</th>
                    <th className="p-4 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {pools.map((pool, idx) => (
                    <tr key={`${pool.name}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{pool._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Database className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{pool.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{pool.ranges || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{pool.next_pool || "none"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{pool.comment || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        used.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Hash className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No addresses currently in use</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Pool</th>
                    <th className="p-4 text-left font-medium">Owner</th>
                    <th className="p-4 text-left font-medium">Info</th>
                  </tr>
                </thead>
                <tbody>
                  {used.map((entry, idx) => (
                    <tr key={`${entry.address}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{entry.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                          {entry.pool || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.owner || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.info || "-"}</span>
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
