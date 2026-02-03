"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe, Network, Users, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface ZerotierSettings {
  zt_instance?: string
  identity?: string
  port?: string
  disabled?: string
}

interface ZerotierNetwork {
  _index?: string
  name?: string
  network?: string
  status?: string
  type?: string
  bridge?: string
  broadcast_enabled?: string
  mac?: string
  mtu?: string
  dhcp?: string
  disabled?: string
}

interface ZerotierSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "networks"

export function ZerotierSection({ deviceId }: ZerotierSectionProps) {
  const [settings, setSettings] = useState<ZerotierSettings | null>(null)
  const [networks, setNetworks] = useState<ZerotierNetwork[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/zerotier/print")
        if (result.success && result.data) {
          const data = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(data as ZerotierSettings)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/zerotier/interface/print")
        if (result.success && result.data) {
          setNetworks(result.data as ZerotierNetwork[])
        } else {
          setNetworks([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch ZeroTier data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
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

  const isEnabled = settings?.disabled !== "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          ZeroTier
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
          <Globe className="h-4 w-4" />
          Instance
        </button>
        <button
          onClick={() => setActiveTab("networks")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "networks" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Networks ({networks.length})
        </button>
      </div>

      {activeTab === "settings" ? (
        !settings ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Globe className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>ZeroTier not available</p>
            <p className="text-sm mt-2">ZeroTier package may not be installed</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <Globe className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">ZeroTier Instance</div>
                <div className="text-sm text-muted-foreground">
                  Port: {settings.port || "9993"}
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            {settings.identity && (
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground mb-1">Node Identity</div>
                <code className="text-sm text-foreground font-mono break-all">{settings.identity}</code>
              </div>
            )}
          </div>
        )
      ) : (
        networks.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No ZeroTier networks joined</p>
            <p className="text-sm mt-2">Join a network to create secure virtual connections</p>
          </div>
        ) : (
          <div className="space-y-3">
            {networks.map((network, idx) => (
              <div
                key={`${network.network}-${idx}`}
                className={`bg-card rounded-lg p-4 ${network.disabled === "true" ? "opacity-50" : ""}`}
              >
                <div className="flex items-center gap-3 mb-3">
                  <Network className="h-5 w-5 text-foreground" />
                  <div>
                    <div className="font-medium text-foreground">{network.name || "Unnamed Network"}</div>
                    <code className="text-xs text-muted-foreground">{network.network || "-"}</code>
                  </div>
                  <div className="ml-auto flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      network.status === "OK" ? "bg-secondary text-foreground" :
                      network.status === "ACCESS_DENIED" ? "bg-secondary text-muted-foreground" :
                      "bg-secondary text-muted-foreground"
                    }`}>
                      {network.status || "Unknown"}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      network.type === "PRIVATE" ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                    }`}>
                      {network.type || "PRIVATE"}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-3 text-sm">
                  <div>
                    <div className="text-muted-foreground">MAC</div>
                    {network.mac ? (
                      <MacAddress mac={network.mac} className="text-foreground" />
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </div>
                  <div>
                    <div className="text-muted-foreground">MTU</div>
                    <div className="text-foreground">{network.mtu || "2800"}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Bridge</div>
                    <div className="text-foreground">{network.bridge === "true" ? "Yes" : "No"}</div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">DHCP</div>
                    <div className="text-foreground">{network.dhcp === "true" ? "Yes" : "No"}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
