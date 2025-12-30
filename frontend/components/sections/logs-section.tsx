"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, AlertCircle, Info, AlertTriangle, Bug } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface LogEntry {
  _index?: string
  time?: string
  topics?: string
  message?: string
}

interface LogsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function LogsSection({ deviceId, refreshKey }: LogsSectionProps) {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchLogs = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/log/print")
      if (result.success && result.data) {
        // Reverse to show newest first
        setEntries((result.data as LogEntry[]).reverse().slice(0, 200))
      } else {
        setError(result.error || "Failed to fetch logs")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch logs")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000,
    onRefresh: () => fetchLogs(false),
  })

  useEffect(() => {
    fetchLogs(true)
  }, [fetchLogs])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchLogs(false)
    }
  }, [refreshKey, fetchLogs])

  const getLogIcon = (topics: string = "") => {
    if (topics.includes("error") || topics.includes("critical")) {
      return <AlertCircle className="h-4 w-4 text-red-500" />
    }
    if (topics.includes("warning")) {
      return <AlertTriangle className="h-4 w-4 text-yellow-500" />
    }
    if (topics.includes("debug")) {
      return <Bug className="h-4 w-4 text-muted-foreground" />
    }
    return <Info className="h-4 w-4 text-muted-foreground" />
  }

  const getLogColor = (topics: string = "") => {
    if (topics.includes("error") || topics.includes("critical")) {
      return "text-foreground"
    }
    if (topics.includes("warning")) {
      return "text-muted-foreground"
    }
    return "text-foreground"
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
        <Button variant="outline" size="sm" onClick={() => fetchLogs(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Logs ({entries.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchLogs(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden flex-1 min-h-[calc(100vh-280px)]">
        <div className="overflow-x-auto h-full overflow-y-auto">
          <table className="w-full">
            <thead className="sticky top-0 bg-card">
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12"></th>
                <th className="p-4 text-left font-medium w-48">Time</th>
                <th className="p-4 text-left font-medium w-40">Topics</th>
                <th className="p-4 text-left font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="font-mono text-sm">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-muted-foreground">
                    No log entries found
                  </td>
                </tr>
              ) : (
                entries.map((entry, idx) => (
                  <tr
                    key={`${entry.time}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      {getLogIcon(entry.topics)}
                    </td>
                    <td className="p-4 text-muted-foreground whitespace-nowrap">
                      {entry.time || "-"}
                    </td>
                    <td className="p-4">
                      <span className="text-xs text-muted-foreground bg-secondary px-2 py-1 rounded">
                        {entry.topics || "-"}
                      </span>
                    </td>
                    <td className={`p-4 ${getLogColor(entry.topics)}`}>
                      {entry.message || "-"}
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
