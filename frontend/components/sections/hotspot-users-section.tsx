"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Users, User, Key } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HotspotUser {
  _index?: string
  name?: string
  password?: string
  server?: string
  profile?: string
  mac_address?: string
  address?: string
  email?: string
  limit_uptime?: string
  limit_bytes_in?: string
  limit_bytes_out?: string
  limit_bytes_total?: string
  uptime?: string
  bytes_in?: string
  bytes_out?: string
  disabled?: string
  comment?: string
}

interface HotspotUsersSectionProps {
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

export function HotspotUsersSection({ deviceId }: HotspotUsersSectionProps) {
  const [users, setUsers] = useState<HotspotUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/hotspot/user/print")
      if (result.success && result.data) {
        setUsers(result.data as HotspotUser[])
      } else {
        setUsers([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch hotspot users")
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

  const activeCount = users.filter(u => u.disabled !== "true").length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Hotspot Users ({users.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Stats */}
      {users.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{users.length}</div>
            <div className="text-sm text-muted-foreground">Total Users</div>
          </div>
          <div className="bg-card rounded-lg p-3">
            <div className="text-2xl font-bold text-foreground">{activeCount}</div>
            <div className="text-sm text-muted-foreground">Active</div>
          </div>
        </div>
      )}

      {users.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No hotspot users configured</p>
          <p className="text-sm mt-2">Create users to allow hotspot authentication</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Username</th>
                  <th className="p-4 text-left font-medium">Profile</th>
                  <th className="p-4 text-left font-medium">Server</th>
                  <th className="p-4 text-left font-medium">Uptime</th>
                  <th className="p-4 text-left font-medium">Traffic</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user, idx) => (
                  <tr
                    key={`${user.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      user.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{user._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <User className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{user.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                        {user.profile || "default"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{user.server || "all"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{user.uptime || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="text-sm">
                        <span className="text-muted-foreground">↓{formatBytes(user.bytes_in)}</span>
                        <span className="text-muted-foreground mx-1">/</span>
                        <span className="text-muted-foreground">↑{formatBytes(user.bytes_out)}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        user.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {user.disabled === "true" ? "Disabled" : "Enabled"}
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
