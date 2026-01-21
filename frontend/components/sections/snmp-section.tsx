"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Activity, Server, Users, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SnmpSettings {
  enabled?: string
  contact?: string
  location?: string
  engine_id?: string
  trap_community?: string
  trap_version?: string
  trap_target?: string
}

interface SnmpCommunity {
  _index?: string
  name?: string
  addresses?: string
  security?: string
  read_access?: string
  write_access?: string
  disabled?: string
}

interface SnmpSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "communities"

export function SnmpSection({ deviceId }: SnmpSectionProps) {
  const [settings, setSettings] = useState<SnmpSettings | null>(null)
  const [communities, setCommunities] = useState<SnmpCommunity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/snmp/print")
        if (result.success && result.data) {
          const snmpData = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(snmpData as SnmpSettings)
        } else {
          setError(result.error || "Failed to fetch SNMP settings")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/snmp/community/print")
        if (result.success && result.data) {
          setCommunities(result.data as SnmpCommunity[])
        } else {
          setError(result.error || "Failed to fetch SNMP communities")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch SNMP data")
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
        <h2 className="text-lg font-semibold text-foreground">SNMP</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Status Card */}
      <div className="bg-card rounded-lg p-4">
        <div className="flex items-center gap-3">
          <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
            <Activity className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
          </div>
          <div>
            <div className="font-medium text-foreground">SNMP Service</div>
            <div className="text-sm text-muted-foreground">
              {isEnabled ? "Running" : "Disabled"} • Simple Network Management Protocol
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
          onClick={() => setActiveTab("settings")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "settings" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Server className="h-4 w-4" />
          Settings
        </button>
        <button
          onClick={() => setActiveTab("communities")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "communities" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          Communities
        </button>
      </div>

      {activeTab === "settings" ? (
        <div className="bg-card rounded-lg p-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className="text-sm text-muted-foreground">Contact</div>
              <div className="text-foreground font-medium">{settings?.contact || "Not set"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Location</div>
              <div className="text-foreground font-medium">{settings?.location || "Not set"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Engine ID</div>
              <div className="text-foreground font-medium font-mono text-sm">
                {settings?.engine_id || "Auto"}
              </div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Trap Version</div>
              <div className="text-foreground font-medium">{settings?.trap_version || "1"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Trap Community</div>
              <div className="text-foreground font-medium">{settings?.trap_community || "public"}</div>
            </div>
            <div>
              <div className="text-sm text-muted-foreground">Trap Target</div>
              <div className="text-foreground font-medium">{settings?.trap_target || "None"}</div>
            </div>
          </div>
        </div>
      ) : (
        communities.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No SNMP communities configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Addresses</th>
                    <th className="p-4 text-left font-medium">Security</th>
                    <th className="p-4 text-left font-medium">Access</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {communities.map((community, idx) => (
                    <tr
                      key={`${community.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        community.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{community._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{community.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{community.addresses || "any"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{community.security || "none"}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex gap-2">
                          {community.read_access === "true" && (
                            <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">Read</span>
                          )}
                          {community.write_access === "true" && (
                            <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">Write</span>
                          )}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          community.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {community.disabled === "true" ? "Disabled" : "Enabled"}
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
