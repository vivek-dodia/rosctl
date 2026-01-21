"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Phone, Users, UserCheck, Clock, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface PPPSecret {
  _index?: string
  name?: string
  service?: string
  caller_id?: string
  profile?: string
  local_address?: string
  remote_address?: string
  routes?: string
  disabled?: string
  comment?: string
}

interface PPPActive {
  _index?: string
  name?: string
  service?: string
  caller_id?: string
  address?: string
  uptime?: string
  encoding?: string
  session_id?: string
  radius?: string
}

interface PPPSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "active" | "secrets"

export function PPPSection({ deviceId }: PPPSectionProps) {
  const [secrets, setSecrets] = useState<PPPSecret[]>([])
  const [active, setActive] = useState<PPPActive[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("active")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "active") {
        const result = await api.executeCommand(deviceId, "/ppp/active/print")
        if (result.success && result.data) {
          setActive(result.data as PPPActive[])
        } else {
          setError(result.error || "Failed to fetch active sessions")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ppp/secret/print")
        if (result.success && result.data) {
          setSecrets(result.data as PPPSecret[])
        } else {
          setError(result.error || "Failed to fetch PPP secrets")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch PPP data")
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

  const isDisabled = (secret: PPPSecret) => secret.disabled === "true"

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
          PPP ({activeTab === "active" ? `${active.length} active` : `${secrets.length} secrets`})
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
          <Phone className="h-4 w-4" />
          Active Sessions
        </button>
        <button
          onClick={() => setActiveTab("secrets")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "secrets" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Secrets
        </button>
      </div>

      {activeTab === "active" ? (
        active.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Phone className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No active PPP sessions</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Service</th>
                    <th className="p-4 text-left font-medium">Caller ID</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                    <th className="p-4 text-left font-medium">Encoding</th>
                  </tr>
                </thead>
                <tbody>
                  {active.map((session, idx) => (
                    <tr
                      key={`${session.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{session._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <UserCheck className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{session.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {session.service || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{session.caller_id || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{session.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <Clock className="h-3 w-3" />
                          {session.uptime || "-"}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{session.encoding || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        secrets.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No PPP secrets configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Service</th>
                    <th className="p-4 text-left font-medium">Profile</th>
                    <th className="p-4 text-left font-medium">Local Address</th>
                    <th className="p-4 text-left font-medium">Remote Address</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {secrets.map((secret, idx) => (
                    <tr
                      key={`${secret.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(secret) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{secret._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{secret.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {secret.service || "any"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{secret.profile || "default"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{secret.local_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{secret.remote_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(secret) ? "bg-secondary text-muted-foreground" : "bg-secondary text-foreground"
                        }`}>
                          {isDisabled(secret) ? "Disabled" : "Active"}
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
