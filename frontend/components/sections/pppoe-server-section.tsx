"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Server, Users, Zap, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface PppoeServer {
  _index?: string
  service_name?: string
  interface?: string
  max_mtu?: string
  max_mru?: string
  mrru?: string
  authentication?: string
  default_profile?: string
  one_session_per_host?: string
  disabled?: string
}

interface PppoeActive {
  _index?: string
  name?: string
  service?: string
  caller_id?: string
  address?: string
  uptime?: string
  encoding?: string
}

interface PppoeServerSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "servers" | "active"

export function PppoeServerSection({ deviceId }: PppoeServerSectionProps) {
  const [servers, setServers] = useState<PppoeServer[]>([])
  const [active, setActive] = useState<PppoeActive[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("servers")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "servers") {
        const result = await api.executeCommand(deviceId, "/interface/pppoe-server/server/print")
        if (result.success && result.data) {
          setServers(result.data as PppoeServer[])
        } else {
          setServers([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ppp/active/print")
        if (result.success && result.data) {
          const pppoeActive = (result.data as PppoeActive[]).filter(
            conn => conn.service === "pppoe"
          )
          setActive(pppoeActive)
        } else {
          setActive([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch PPPoE data")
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
          PPPoE Server ({activeTab === "servers" ? servers.length : active.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("servers")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "servers" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Server className="h-4 w-4" />
          Servers
        </button>
        <button
          onClick={() => setActiveTab("active")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "active" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Active ({active.length})
        </button>
      </div>

      {activeTab === "servers" ? (
        servers.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No PPPoE servers configured</p>
            <p className="text-sm mt-2">PPPoE servers are used by ISPs to authenticate subscribers</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Service Name</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Max MTU</th>
                    <th className="p-4 text-left font-medium">Auth</th>
                    <th className="p-4 text-left font-medium">Profile</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {servers.map((server, idx) => (
                    <tr
                      key={`${server.service_name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        server.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Zap className="h-4 w-4 text-yellow-400" />
                          <span className="text-sm font-medium text-foreground">{server.service_name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{server.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server.max_mtu || "1480"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server.authentication || "mschap2"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server.default_profile || "default"}</span>
                      </td>
                      <td className="p-4">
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
            </div>
          </div>
        )
      ) : (
        active.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No active PPPoE connections</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">User</th>
                    <th className="p-4 text-left font-medium">Caller ID</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                    <th className="p-4 text-left font-medium">Encoding</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((conn, idx) => (
                    <tr key={`${conn.name}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{conn._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Users className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{conn.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{conn.caller_id || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{conn.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {conn.uptime || "-"}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{conn.encoding || "-"}</span>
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
