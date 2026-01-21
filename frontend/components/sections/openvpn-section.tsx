"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Server, User, Clock, Lock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface OvpnServer {
  enabled?: string
  port?: string
  mode?: string
  netmask?: string
  mac_address?: string
  certificate?: string
  cipher?: string
  auth?: string
  require_client_certificate?: string
  default_profile?: string
  max_mtu?: string
}

interface OvpnActive {
  _index?: string
  name?: string
  service?: string
  caller_id?: string
  address?: string
  uptime?: string
  encoding?: string
}

interface OpenVpnSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "active" | "server"

export function OpenVpnSection({ deviceId }: OpenVpnSectionProps) {
  const [server, setServer] = useState<OvpnServer | null>(null)
  const [active, setActive] = useState<OvpnActive[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("active")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "active") {
        const result = await api.executeCommand(deviceId, "/interface/ovpn-server/server/print")
        if (result.success && result.data) {
          const serverData = Array.isArray(result.data) ? result.data[0] : result.data
          setServer(serverData as OvpnServer)
        }
        const activeResult = await api.executeCommand(deviceId, "/ppp/active/print")
        if (activeResult.success && activeResult.data) {
          const ovpnActive = (activeResult.data as OvpnActive[]).filter(
            conn => conn.service === "ovpn"
          )
          setActive(ovpnActive)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/ovpn-server/server/print")
        if (result.success && result.data) {
          const serverData = Array.isArray(result.data) ? result.data[0] : result.data
          setServer(serverData as OvpnServer)
        } else {
          setError(result.error || "Failed to fetch OpenVPN server config")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch OpenVPN data")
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

  const isEnabled = server?.enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          OpenVPN ({active.length} connected)
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Server Status Card */}
      <div className="bg-card rounded-lg p-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${isEnabled ? "bg-orange-500/20" : "bg-secondary"}`}>
            <Shield className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
          </div>
          <div>
            <div className="font-medium text-foreground">OpenVPN Server</div>
            <div className="text-sm text-muted-foreground">
              {isEnabled ? `Running on port ${server?.port || "1194"} (${server?.mode || "ip"})` : "Disabled"}
            </div>
          </div>
          <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
            isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
          }`}>
            {isEnabled ? "Enabled" : "Disabled"}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("active")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "active" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <User className="h-4 w-4" />
          Active Sessions
        </button>
        <button
          onClick={() => setActiveTab("server")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "server" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Server className="h-4 w-4" />
          Server Config
        </button>
      </div>

      {activeTab === "active" ? (
        active.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Lock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No active OpenVPN connections</p>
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
                    <tr
                      key={`${conn.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{conn._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <User className="h-4 w-4 text-foreground" />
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
      ) : (
        <div className="bg-card rounded-lg p-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <div className="text-sm text-muted-foreground">Port</div>
              <div className="text-foreground font-medium">{server?.port || "1194"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Mode</div>
              <div className="text-foreground font-medium">{server?.mode || "ip"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Cipher</div>
              <div className="text-foreground font-medium">{server?.cipher || "aes256"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Auth</div>
              <div className="text-foreground font-medium">{server?.auth || "sha1"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Certificate</div>
              <div className="text-foreground font-medium">{server?.certificate || "none"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Require Client Cert</div>
              <div className="text-foreground font-medium">
                {server?.require_client_certificate === "true" ? "Yes" : "No"}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
