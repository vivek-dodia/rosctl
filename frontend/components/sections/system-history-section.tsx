"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, History, User, Clock, FileEdit } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HistoryEntry {
  _index?: string
  time?: string
  action?: string
  by?: string
  policy?: string
  undo?: string
  redo?: string
}

interface SystemHistorySectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemHistorySection({ deviceId }: SystemHistorySectionProps) {
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/history/print")
      if (result.success && result.data) {
        setHistory(result.data as HistoryEntry[])
      } else {
        setError(result.error || "Failed to fetch history")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch history")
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Configuration History ({history.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {history.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <History className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No configuration history available</p>
          <p className="text-sm mt-2">Changes to the configuration will appear here</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Time</th>
                  <th className="p-4 text-left font-medium">Action</th>
                  <th className="p-4 text-left font-medium">By</th>
                  <th className="p-4 text-left font-medium">Policy</th>
                  <th className="p-4 text-left font-medium">Undo/Redo</th>
                </tr>
              </thead>
              <tbody>
                {history.map((entry, idx) => (
                  <tr
                    key={`${entry.time}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {entry.time || "-"}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <FileEdit className="h-4 w-4 text-foreground" />
                        <code className="text-sm text-foreground">{entry.action || "-"}</code>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <User className="h-3 w-3" />
                        {entry.by || "system"}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{entry.policy || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2 text-sm">
                        {entry.undo && (
                          <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                            Undo
                          </span>
                        )}
                        {entry.redo && (
                          <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                            Redo
                          </span>
                        )}
                        {!entry.undo && !entry.redo && (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </div>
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
