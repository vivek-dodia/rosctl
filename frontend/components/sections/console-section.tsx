"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Monitor, Plug } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ConsolePort {
  _index?: string
  port?: string
  channel?: string
  term?: string
  disabled?: string
}

interface ConsoleSectionProps {
  deviceId: number
  refreshKey?: number
}

export function ConsoleSection({ deviceId }: ConsoleSectionProps) {
  const [ports, setPorts] = useState<ConsolePort[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/console/print")
      if (result.success && result.data) {
        setPorts(result.data as ConsolePort[])
      } else {
        setPorts([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch console ports")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Console Ports ({ports.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {ports.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Monitor className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No console ports configured</p>
          <p className="text-sm mt-2">Serial console ports appear here</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Port</th>
                  <th className="p-4 text-left font-medium">Channel</th>
                  <th className="p-4 text-left font-medium">Terminal</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {ports.map((port, idx) => (
                  <tr
                    key={`${port.port}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      port.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{port._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Plug className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{port.port || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{port.channel || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                        {port.term || "vt102"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        port.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {port.disabled === "true" ? "Disabled" : "Enabled"}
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
