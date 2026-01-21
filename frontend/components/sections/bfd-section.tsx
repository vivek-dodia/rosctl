"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Zap, Network, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface BfdSession {
  _index?: string
  remote_address?: string
  local_address?: string
  interface?: string
  state?: string
  state_changes?: string
  uptime?: string
  desired_tx_interval?: string
  actual_tx_interval?: string
  required_min_rx?: string
  remote_min_rx?: string
  multiplier?: string
  hold_time?: string
  protocols?: string
  disabled?: string
}

interface BfdSectionProps {
  deviceId: number
  refreshKey?: number
}

export function BfdSection({ deviceId }: BfdSectionProps) {
  const [sessions, setSessions] = useState<BfdSession[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/routing/bfd/session/print")
      if (result.success && result.data) {
        setSessions(result.data as BfdSession[])
      } else {
        setSessions([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch BFD sessions")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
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

  const upCount = sessions.filter(s => s.state === "up").length
  const downCount = sessions.filter(s => s.state !== "up").length

  const getStateColor = (state: string) => {
    switch (state?.toLowerCase()) {
      case "up": return "bg-secondary text-foreground"
      case "down": return "bg-secondary text-muted-foreground"
      case "init": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          BFD Sessions ({sessions.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Stats */}
      {sessions.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{sessions.length}</div>
            <div className="text-sm text-muted-foreground">Total Sessions</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{upCount}</div>
            <div className="text-sm text-muted-foreground">Up</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-muted-foreground">{downCount}</div>
            <div className="text-sm text-muted-foreground">Down</div>
          </div>
        </div>
      )}

      {sessions.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Zap className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No BFD sessions</p>
          <p className="text-sm mt-2">BFD provides fast failure detection for routing protocols</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Remote</th>
                  <th className="p-4 text-left font-medium">Local</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">State</th>
                  <th className="p-4 text-left font-medium">Uptime</th>
                  <th className="p-4 text-left font-medium">Protocols</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session, idx) => (
                  <tr
                    key={`${session.remote_address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      session.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{session._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{session.remote_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{session.local_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{session.interface || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStateColor(session.state || "")}`}>
                        {session.state || "unknown"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{session.uptime || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{session.protocols || "-"}</span>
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
