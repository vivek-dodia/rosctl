"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cpu, Activity, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ProfileEntry {
  _index?: string
  name?: string
  usage?: string
  events?: string
}

interface ProfileSectionProps {
  deviceId: number
  refreshKey?: number
}

export function ProfileSection({ deviceId }: ProfileSectionProps) {
  const [entries, setEntries] = useState<ProfileEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/tool/profile/print")
      if (result.success && result.data) {
        setEntries(result.data as ProfileEntry[])
      } else {
        setEntries([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch profiler data")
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

  // Parse usage percentages and sort by usage
  const sortedEntries = [...entries].sort((a, b) => {
    const usageA = parseFloat(a.usage?.replace('%', '') || '0')
    const usageB = parseFloat(b.usage?.replace('%', '') || '0')
    return usageB - usageA
  })

  const totalUsage = sortedEntries.reduce((sum, e) => {
    return sum + parseFloat(e.usage?.replace('%', '') || '0')
  }, 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          CPU Profiler
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {entries.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Cpu className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No profiler data available</p>
          <p className="text-sm mt-2">CPU profiler shows real-time CPU usage by process</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary */}
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-card rounded-lg p-3">
              <div className="text-2xl font-bold text-foreground">{entries.length}</div>
              <div className="text-sm text-muted-foreground">Processes</div>
            </div>
            <div className="bg-card rounded-lg p-3">
              <div className="text-2xl font-bold text-foreground">{totalUsage.toFixed(1)}%</div>
              <div className="text-sm text-muted-foreground">Total CPU</div>
            </div>
          </div>

          {/* Top Processes */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <Activity className="h-4 w-4 text-foreground" />
              <span className="font-medium text-foreground">CPU Usage by Process</span>
            </div>

            <div className="space-y-3">
              {sortedEntries.slice(0, 10).map((entry, idx) => {
                const usage = parseFloat(entry.usage?.replace('%', '') || '0')
                return (
                  <div key={`${entry.name}-${idx}`} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-foreground font-medium">{entry.name || "unknown"}</span>
                      <span className={`font-mono ${
                        usage > 50 ? "text-red-400" : usage > 20 ? "text-yellow-400" : "text-muted-foreground"
                      }`}>
                        {entry.usage || "0%"}
                      </span>
                    </div>
                    <div className="h-2 bg-secondary rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          usage > 50 ? "bg-red-500" : usage > 20 ? "bg-yellow-500" : "bg-blue-500"
                        }`}
                        style={{ width: `${Math.min(usage, 100)}%` }}
                      />
                    </div>
                    {entry.events && (
                      <div className="text-xs text-muted-foreground">
                        {entry.events} events
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            {sortedEntries.length > 10 && (
              <div className="mt-4 pt-4 border-t border-border text-center text-sm text-muted-foreground">
                +{sortedEntries.length - 10} more processes
              </div>
            )}
          </div>

          {/* Full List */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Process</th>
                    <th className="p-4 text-right font-medium">CPU Usage</th>
                    <th className="p-4 text-right font-medium">Events</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedEntries.map((entry, idx) => {
                    const usage = parseFloat(entry.usage?.replace('%', '') || '0')
                    return (
                      <tr key={`${entry.name}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{idx + 1}</span>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <Cpu className={`h-4 w-4 ${
                              usage > 50 ? "text-red-400" : usage > 20 ? "text-yellow-400" : "text-foreground"
                            }`} />
                            <span className="text-sm font-medium text-foreground">{entry.name || "unknown"}</span>
                          </div>
                        </td>
                        <td className="p-4 text-right">
                          <span className={`text-sm font-mono ${
                            usage > 50 ? "text-red-400" : usage > 20 ? "text-yellow-400" : "text-foreground"
                          }`}>
                            {entry.usage || "0%"}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          <span className="text-sm text-muted-foreground">{entry.events || "-"}</span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
