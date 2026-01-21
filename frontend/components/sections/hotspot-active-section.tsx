"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Users, Wifi, Clock, Globe } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HotspotActive {
  _index?: string
  user?: string
  address?: string
  mac_address?: string
  server?: string
  login_by?: string
  uptime?: string
  idle_time?: string
  session_time_left?: string
  idle_timeout?: string
  keepalive_timeout?: string
  bytes_in?: string
  bytes_out?: string
  packets_in?: string
  packets_out?: string
}

interface HotspotActiveSectionProps {
  deviceId: number
  refreshKey?: number
}

function formatBytes(bytes: string | undefined): string {
  if (!bytes) return "0 B"
  const num = parseInt(bytes)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function HotspotActiveSection({ deviceId }: HotspotActiveSectionProps) {
  const [active, setActive] = useState<HotspotActive[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/hotspot/active/print")
      if (result.success && result.data) {
        setActive(result.data as HotspotActive[])
      } else {
        setActive([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch active sessions")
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

  const totalBytesIn = active.reduce((sum, s) => sum + (parseInt(s.bytes_in || "0") || 0), 0)
  const totalBytesOut = active.reduce((sum, s) => sum + (parseInt(s.bytes_out || "0") || 0), 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Active Hotspot Sessions ({active.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Stats */}
      {active.length > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{active.length}</div>
            <div className="text-sm text-muted-foreground">Connected</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{formatBytes(totalBytesIn.toString())}</div>
            <div className="text-sm text-muted-foreground">Total Download</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{formatBytes(totalBytesOut.toString())}</div>
            <div className="text-sm text-muted-foreground">Total Upload</div>
          </div>
        </div>
      )}

      {active.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No active hotspot sessions</p>
          <p className="text-sm mt-2">Users will appear here when they connect</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">User</th>
                  <th className="p-4 text-left font-medium">IP Address</th>
                  <th className="p-4 text-left font-medium">MAC</th>
                  <th className="p-4 text-left font-medium">Login By</th>
                  <th className="p-4 text-left font-medium">Uptime</th>
                  <th className="p-4 text-left font-medium">Traffic</th>
                </tr>
              </thead>
              <tbody>
                {active.map((session, idx) => (
                  <tr key={`${session.mac_address}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{session._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Wifi className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{session.user || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{session.address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{session.mac_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                        {session.login_by || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        <span className="text-sm text-muted-foreground">{session.uptime || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm">
                        <span className="text-muted-foreground">↓{formatBytes(session.bytes_in)}</span>
                        <span className="text-muted-foreground mx-1">/</span>
                        <span className="text-muted-foreground">↑{formatBytes(session.bytes_out)}</span>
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
