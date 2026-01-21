"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Activity, Server, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface TrafficFlowSettings {
  enabled?: string
  interfaces?: string
  cache_entries?: string
  active_flow_timeout?: string
  inactive_flow_timeout?: string
}

interface TrafficFlowTarget {
  _index?: string
  dst_address?: string
  port?: string
  version?: string
  v9_template_refresh?: string
  v9_template_timeout?: string
  disabled?: string
}

interface TrafficFlowSectionProps {
  deviceId: number
  refreshKey?: number
}

export function TrafficFlowSection({ deviceId }: TrafficFlowSectionProps) {
  const [settings, setSettings] = useState<TrafficFlowSettings | null>(null)
  const [targets, setTargets] = useState<TrafficFlowTarget[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [settingsResult, targetsResult] = await Promise.all([
        api.executeCommand(deviceId, "/ip/traffic-flow/print"),
        api.executeCommand(deviceId, "/ip/traffic-flow/target/print")
      ])

      if (settingsResult.success && settingsResult.data) {
        const data = Array.isArray(settingsResult.data) ? settingsResult.data[0] : settingsResult.data
        setSettings(data as TrafficFlowSettings)
      }
      if (targetsResult.success && targetsResult.data) {
        setTargets(targetsResult.data as TrafficFlowTarget[])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch Traffic Flow config")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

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

  const isEnabled = settings?.enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Traffic Flow (NetFlow/IPFIX)
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Settings Card */}
      {settings && (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
              <Activity className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
            </div>
            <div>
              <div className="font-medium text-foreground">Traffic Flow Export</div>
              <div className="text-sm text-muted-foreground">
                Interfaces: {settings.interfaces || "all"}
              </div>
            </div>
            <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
              isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
            }`}>
              {isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">Cache Entries</div>
              <div className="text-foreground font-medium">{settings.cache_entries || "4k"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Active Timeout</div>
              <div className="text-foreground font-medium">{settings.active_flow_timeout || "1m"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Inactive Timeout</div>
              <div className="text-foreground font-medium">{settings.inactive_flow_timeout || "15s"}</div>
            </div>
          </div>
        </div>
      )}

      {/* Targets */}
      <div className="flex items-center gap-2">
        <Server className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm font-medium text-foreground">Targets ({targets.length})</span>
      </div>

      {targets.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No Traffic Flow targets configured</p>
          <p className="text-sm mt-2">Add collectors to receive NetFlow/IPFIX data</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Destination</th>
                  <th className="p-4 text-left font-medium">Port</th>
                  <th className="p-4 text-left font-medium">Version</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((target, idx) => (
                  <tr
                    key={`${target.dst_address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      target.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{target._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{target.dst_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{target.port || "2055"}</span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        {target.version || "9"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        target.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {target.disabled === "true" ? "Disabled" : "Enabled"}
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
