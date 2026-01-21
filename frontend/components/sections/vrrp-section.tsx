"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Network } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface VrrpInterface {
  _index?: string
  name?: string
  interface?: string
  vrid?: string
  priority?: string
  interval?: string
  preemption_mode?: string
  authentication?: string
  version?: string
  v3_protocol?: string
  group_master?: string
  master_interface?: string
  running?: string
  disabled?: string
  comment?: string
}

interface VrrpSectionProps {
  deviceId: number
  refreshKey?: number
}

export function VrrpSection({ deviceId }: VrrpSectionProps) {
  const [interfaces, setInterfaces] = useState<VrrpInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/vrrp/print")
      if (result.success && result.data) {
        setInterfaces(result.data as VrrpInterface[])
      } else {
        setInterfaces([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch VRRP interfaces")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

  const isRunning = (iface: VrrpInterface) => iface.running === "true"
  const isDisabled = (iface: VrrpInterface) => iface.disabled === "true"
  const isMaster = (iface: VrrpInterface) => iface.group_master === "true" || iface.master_interface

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
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const masterCount = interfaces.filter(i => isMaster(i)).length
  const backupCount = interfaces.filter(i => !isMaster(i) && isRunning(i)).length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          VRRP ({interfaces.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Stats */}
      {interfaces.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{interfaces.length}</div>
            <div className="text-sm text-muted-foreground">Total</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{masterCount}</div>
            <div className="text-sm text-muted-foreground">Master</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-muted-foreground">{backupCount}</div>
            <div className="text-sm text-muted-foreground">Backup</div>
          </div>
        </div>
      )}

      {interfaces.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No VRRP interfaces configured</p>
          <p className="text-sm mt-2">VRRP provides router redundancy with virtual IP failover</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">VRID</th>
                  <th className="p-4 text-left font-medium">Priority</th>
                  <th className="p-4 text-left font-medium">Interval</th>
                  <th className="p-4 text-left font-medium">Role</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {interfaces.map((iface, idx) => (
                  <tr
                    key={`${iface.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(iface) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Shield className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Network className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm text-foreground">{iface.interface || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        {iface.vrid || "1"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{iface.priority || "100"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.interval || "1s"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isMaster(iface)
                          ? "bg-secondary text-foreground"
                          : "bg-secondary text-muted-foreground"
                      }`}>
                        {isMaster(iface) ? "Master" : "Backup"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isRunning(iface)
                          ? "bg-secondary text-foreground"
                          : "bg-secondary text-muted-foreground"
                      }`}>
                        {isRunning(iface) ? "Running" : "Stopped"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
