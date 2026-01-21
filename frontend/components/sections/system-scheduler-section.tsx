"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Clock, Play, Pause } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SchedulerData {
  _index?: string
  name?: string
  start_date?: string
  start_time?: string
  interval?: string
  on_event?: string
  run_count?: string
  next_run?: string
  owner?: string
  policy?: string
  disabled?: string
  comment?: string
}

interface SystemSchedulerSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemSchedulerSection({ deviceId }: SystemSchedulerSectionProps) {
  const [schedules, setSchedules] = useState<SchedulerData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchSchedules = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/scheduler/print")
      if (result.success && result.data) {
        setSchedules(result.data as SchedulerData[])
      } else {
        setError(result.error || "Failed to fetch schedules")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch schedules")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchSchedules(false),
  })

  useEffect(() => {
    fetchSchedules(true)
  }, [fetchSchedules])

  const isDisabled = (item: SchedulerData) => item.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchSchedules()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Scheduler ({schedules.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchSchedules(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Name</th>
                <th className="p-4 text-left font-medium">Start Time</th>
                <th className="p-4 text-left font-medium">Interval</th>
                <th className="p-4 text-left font-medium">Next Run</th>
                <th className="p-4 text-left font-medium">Run Count</th>
                <th className="p-4 text-left font-medium">On Event</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {schedules.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    No scheduled tasks configured
                  </td>
                </tr>
              ) : (
                schedules.map((schedule, idx) => (
                  <tr
                    key={`${schedule.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(schedule) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{schedule._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{schedule.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-col">
                        <span className="text-sm text-foreground">{schedule.start_time || "-"}</span>
                        {schedule.start_date && (
                          <span className="text-xs text-muted-foreground">{schedule.start_date}</span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{schedule.interval || "once"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{schedule.next_run || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{schedule.run_count || "0"}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-xs text-muted-foreground bg-secondary px-2 py-1 rounded max-w-[200px] truncate block">
                        {schedule.on_event || "-"}
                      </code>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(schedule)
                            ? "bg-destructive/10 text-destructive"
                            : "bg-secondary text-foreground"
                        }`}
                      >
                        {isDisabled(schedule) ? (
                          <>
                            <Pause className="h-3 w-3" />
                            Disabled
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" />
                            Active
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
