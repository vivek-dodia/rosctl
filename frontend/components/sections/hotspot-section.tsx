"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Users, Wifi, UserCheck, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HotspotUser {
  _index?: string
  name?: string
  password?: string
  profile?: string
  mac_address?: string
  limit_uptime?: string
  limit_bytes_in?: string
  limit_bytes_out?: string
  disabled?: string
  comment?: string
}

interface HotspotActive {
  _index?: string
  user?: string
  address?: string
  mac_address?: string
  uptime?: string
  session_time_left?: string
  bytes_in?: string
  bytes_out?: string
  server?: string
}

interface HotspotSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "active" | "users"

function formatBytes(bytes: string | undefined): string {
  if (!bytes) return "-"
  const num = parseInt(bytes, 10)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
  return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export function HotspotSection({ deviceId }: HotspotSectionProps) {
  const [users, setUsers] = useState<HotspotUser[]>([])
  const [active, setActive] = useState<HotspotActive[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("active")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "active") {
        const result = await api.executeCommand(deviceId, "/ip/hotspot/active/print")
        if (result.success && result.data) {
          setActive(result.data as HotspotActive[])
        } else {
          setError(result.error || "Failed to fetch active sessions")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/hotspot/user/print")
        if (result.success && result.data) {
          setUsers(result.data as HotspotUser[])
        } else {
          setError(result.error || "Failed to fetch users")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch hotspot data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const isDisabled = (user: HotspotUser) => user.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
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
          Hotspot ({activeTab === "active" ? `${active.length} active` : `${users.length} users`})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("active")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "active" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Wifi className="h-4 w-4" />
          Active Sessions
        </button>
        <button
          onClick={() => setActiveTab("users")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "users" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Users
        </button>
      </div>

      {activeTab === "active" ? (
        active.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Wifi className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No active hotspot sessions</p>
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
                    <th className="p-4 text-left font-medium">MAC Address</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                    <th className="p-4 text-left font-medium">Traffic</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((session, idx) => (
                    <tr
                      key={`${session.user}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{session._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <UserCheck className="h-4 w-4 text-foreground" />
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
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {session.uptime || "-"}
                        </div>
                      </td>
                      <td className="p-4">
                        <div className="text-sm text-muted-foreground">
                          <span className="text-muted-foreground">↓{formatBytes(session.bytes_in)}</span>
                          {" / "}
                          <span className="text-muted-foreground">↑{formatBytes(session.bytes_out)}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        users.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No hotspot users configured</p>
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
                    <th className="p-4 text-left font-medium">MAC Address</th>
                    <th className="p-4 text-left font-medium">Limits</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((user, idx) => (
                    <tr
                      key={`${user.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(user) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{user._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{user.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{user.profile || "default"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{user.mac_address || "any"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">
                          {user.limit_uptime || user.limit_bytes_in || user.limit_bytes_out || "none"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(user) ? "bg-secondary text-muted-foreground" : "bg-secondary text-foreground"
                        }`}>
                          {isDisabled(user) ? "Disabled" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
