"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Clock, Calendar, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SystemClock {
  date?: string
  time?: string
  time_zone_autodetect?: string
  time_zone_name?: string
  gmt_offset?: string
  dst_active?: string
}

interface SystemClockSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemClockSection({ deviceId }: SystemClockSectionProps) {
  const [clock, setClock] = useState<SystemClock | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/clock/print")
      if (result.success && result.data) {
        const clockData = Array.isArray(result.data) ? result.data[0] : result.data
        setClock(clockData as SystemClock)
      } else {
        setError(result.error || "Failed to fetch clock settings")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch clock settings")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 1000, // Update every second for live clock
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
        <h2 className="text-lg font-semibold text-foreground">System Clock</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg p-6">
        <div className="flex flex-col items-center justify-center py-6">
          <div className="text-5xl font-bold text-foreground font-mono">
            {clock?.time || "00:00:00"}
          </div>
          <div className="flex items-center gap-2 mt-2 text-muted-foreground">
            <Calendar className="h-4 w-4" />
            <span className="text-lg">{clock?.date || "---"}</span>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-6 pt-6 border-t border-border">
          <div className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Timezone</div>
              <div className="text-foreground font-medium">{clock?.time_zone_name || "UTC"}</div>
            </div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">GMT Offset</div>
            <div className="text-foreground font-medium">{clock?.gmt_offset || "+00:00"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Auto-detect TZ</div>
            <div className="text-foreground font-medium">
              {clock?.time_zone_autodetect === "true" ? "Yes" : "No"}
            </div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">DST Active</div>
            <div className="text-foreground font-medium">
              {clock?.dst_active === "true" ? "Yes" : "No"}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
