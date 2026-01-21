"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Users, Wifi, Shield, UserCheck, ArrowRight, Server } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HotspotServer {
  _index?: string
  name?: string
  interface?: string
  "address-pool"?: string
  profile?: string
  disabled?: string
}

interface HotspotUser {
  _index?: string
  name?: string
  server?: string
  profile?: string
  uptime?: string
  disabled?: string
}

interface HotspotActive {
  _index?: string
  user?: string
  address?: string
  uptime?: string
  "bytes-in"?: string
  "bytes-out"?: string
  server?: string
}

interface WalledGarden {
  _index?: string
  dst_host?: string
  action?: string
  disabled?: string
}

interface HotspotOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "servers" | "users" | "active" | "walled"

export function HotspotOverviewSection({ deviceId, onNavigate }: HotspotOverviewSectionProps) {
  const [servers, setServers] = useState<HotspotServer[]>([])
  const [users, setUsers] = useState<HotspotUser[]>([])
  const [active, setActive] = useState<HotspotActive[]>([])
  const [walledGarden, setWalledGarden] = useState<WalledGarden[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [serversResult, usersResult, activeResult, walledResult] = await Promise.all([
        api.executeCommand(deviceId, "/ip/hotspot/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/hotspot/user/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/hotspot/active/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/hotspot/walled-garden/print").catch(() => ({ success: false, data: [] })),
      ])

      setServers(serversResult.success && serversResult.data ? serversResult.data as HotspotServer[] : [])
      setUsers(usersResult.success && usersResult.data ? usersResult.data as HotspotUser[] : [])
      setActive(activeResult.success && activeResult.data ? activeResult.data as HotspotActive[] : [])
      setWalledGarden(walledResult.success && walledResult.data ? walledResult.data as WalledGarden[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch hotspot data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAllData(false),
  })

  useEffect(() => {
    fetchAllData(true)
  }, [fetchAllData])

  const formatBytes = (bytes?: string) => {
    if (!bytes) return "-"
    const num = parseInt(bytes, 10)
    if (isNaN(num)) return bytes
    if (num < 1024) return `${num} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
    return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
  }

  // Calculate stats
  const serversEnabled = servers.filter(s => s.disabled !== "true").length
  const usersEnabled = users.filter(u => u.disabled !== "true").length
  const activeCount = active.length
  const walledEnabled = walledGarden.filter(w => w.disabled !== "true").length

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
        <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Wifi },
    { id: "servers", label: "Servers", icon: Server },
    { id: "users", label: "Users", icon: Users },
    { id: "active", label: "Active", icon: UserCheck },
    { id: "walled", label: "Walled Garden", icon: Shield },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Hotspot Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setActiveTab("servers")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "servers" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${serversEnabled > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Servers</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{serversEnabled}/{servers.length}</div>
          <div className="text-xs text-muted-foreground mt-1">hotspot servers</div>
        </button>

        <button
          onClick={() => setActiveTab("users")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "users" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${usersEnabled > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Users</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{usersEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">configured users</div>
        </button>

        <button
          onClick={() => setActiveTab("active")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "active" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${activeCount > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Active</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{activeCount}</div>
          <div className="text-xs text-muted-foreground mt-1">active sessions</div>
        </button>

        <button
          onClick={() => setActiveTab("walled")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "walled" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${walledEnabled > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Walled Garden</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{walledEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">bypass rules</div>
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Servers Section */}
      {(activeTab === "all" || activeTab === "servers") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Hotspot Servers</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-hotspot")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {servers.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Server className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No hotspot servers configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Address Pool</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {servers.slice(0, activeTab === "all" ? 5 : undefined).map((server, idx) => (
                    <tr
                      key={`server-${server.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        server.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{server.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{server.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{server["address-pool"] || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          server.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {server.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && servers.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("servers")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{servers.length - 5} more servers
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Users Section */}
      {(activeTab === "all" || activeTab === "users") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Hotspot Users</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("hotspot-users")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {users.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No hotspot users configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Username</th>
                    <th className="p-3 text-left font-medium">Server</th>
                    <th className="p-3 text-left font-medium">Profile</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {users.slice(0, activeTab === "all" ? 5 : undefined).map((user, idx) => (
                    <tr
                      key={`user-${user.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        user.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{user.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{user.server || "all"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{user.profile || "default"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          user.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {user.disabled === "true" ? "Disabled" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && users.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("users")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{users.length - 5} more users
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Active Sessions Section */}
      {(activeTab === "all" || activeTab === "active") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Active Sessions</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("hotspot-active")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {active.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <UserCheck className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No active hotspot sessions</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">User</th>
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Uptime</th>
                    <th className="p-3 text-left font-medium">Traffic</th>
                  </tr>
                </thead>
                <tbody>
                  {active.slice(0, activeTab === "all" ? 5 : undefined).map((session, idx) => (
                    <tr
                      key={`active-${session.user}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{session.user || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{session.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{session.uptime || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">
                          ↓{formatBytes(session["bytes-in"])} / ↑{formatBytes(session["bytes-out"])}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && active.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("active")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{active.length - 5} more sessions
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Walled Garden Section */}
      {(activeTab === "all" || activeTab === "walled") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Walled Garden</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("hotspot-walled-garden")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {walledGarden.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Shield className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No walled garden rules configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Destination Host</th>
                    <th className="p-3 text-left font-medium">Action</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {walledGarden.slice(0, activeTab === "all" ? 5 : undefined).map((rule, idx) => (
                    <tr
                      key={`walled-${rule.dst_host}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        rule.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{rule.dst_host || "*"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          rule.action === "allow"
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}>
                          {rule.action || "allow"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          rule.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {rule.disabled === "true" ? "Disabled" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && walledGarden.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("walled")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{walledGarden.length - 5} more rules
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
