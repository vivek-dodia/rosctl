"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Globe, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SocksSettings {
  enabled?: string
  port?: string
  connection_idle_timeout?: string
  max_connections?: string
  version?: string
}

interface SocksUser {
  _index?: string
  name?: string
  address?: string
  disabled?: string
}

interface SocksSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "users"

export function SocksSection({ deviceId }: SocksSectionProps) {
  const [settings, setSettings] = useState<SocksSettings | null>(null)
  const [users, setUsers] = useState<SocksUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/ip/socks/print")
        if (result.success && result.data) {
          const data = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(data as SocksSettings)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/socks/users/print")
        if (result.success && result.data) {
          setUsers(result.data as SocksUser[])
        } else {
          setUsers([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch SOCKS data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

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

  const isEnabled = settings?.enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          SOCKS Proxy
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("settings")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "settings" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Shield className="h-4 w-4" />
          Settings
        </button>
        <button
          onClick={() => setActiveTab("users")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "users" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Users ({users.length})
        </button>
      </div>

      {activeTab === "settings" ? (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
              <Globe className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
            </div>
            <div>
              <div className="font-medium text-foreground">SOCKS Proxy Server</div>
              <div className="text-sm text-muted-foreground">
                Port: {settings?.port || "1080"}
              </div>
            </div>
            <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
              isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
            }`}>
              {isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="p-3 bg-secondary rounded-lg">
              <div className="text-sm text-muted-foreground">Version</div>
              <div className="text-foreground font-medium">{settings?.version || "4"}</div>
            </div>
            <div className="p-3 bg-secondary rounded-lg">
              <div className="text-sm text-muted-foreground">Max Connections</div>
              <div className="text-foreground">{settings?.max_connections || "200"}</div>
            </div>
            <div className="p-3 bg-secondary rounded-lg">
              <div className="text-sm text-muted-foreground">Idle Timeout</div>
              <div className="text-foreground">{settings?.connection_idle_timeout || "2m"}</div>
            </div>
          </div>
        </div>
      ) : (
        users.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No SOCKS users configured</p>
            <p className="text-sm mt-2">Add users to enable authenticated access</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Address</th>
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
                        <span className="text-sm font-medium text-foreground">{user.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{user.address || "any"}</code>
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
        )
      )}
    </div>
  )
}
