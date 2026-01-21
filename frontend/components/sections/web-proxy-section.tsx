"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe, Server, Shield, HardDrive } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WebProxySettings {
  enabled?: string
  src_address?: string
  port?: string
  parent_proxy?: string
  parent_proxy_port?: string
  cache_administrator?: string
  max_cache_size?: string
  cache_on_disk?: string
  max_client_connections?: string
  max_server_connections?: string
  max_fresh_time?: string
  serialize_connections?: string
  always_from_cache?: string
  cache_hit_dscp?: string
  anonymous?: string
}

interface WebProxySectionProps {
  deviceId: number
  refreshKey?: number
}

export function WebProxySection({ deviceId }: WebProxySectionProps) {
  const [settings, setSettings] = useState<WebProxySettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/proxy/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setSettings(data as WebProxySettings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch web proxy settings")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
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

  const isEnabled = settings?.enabled === "true"
  const cacheOnDisk = settings?.cache_on_disk === "true" || settings?.cache_on_disk === "yes"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Web Proxy
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!settings ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Globe className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Web proxy not available</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status Card */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <Globe className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">HTTP Proxy Server</div>
                <div className="text-sm text-muted-foreground">
                  Port: {settings.port || "8080"}
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Source Address</div>
                <div className="text-foreground font-mono">{settings.src_address || "any"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Max Clients</div>
                <div className="text-foreground">{settings.max_client_connections || "600"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Max Servers</div>
                <div className="text-foreground">{settings.max_server_connections || "600"}</div>
              </div>
            </div>
          </div>

          {/* Cache Settings */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <HardDrive className="h-4 w-4 text-foreground" />
              <span className="font-medium text-foreground">Cache Settings</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Max Cache Size</div>
                <div className="text-foreground">{settings.max_cache_size || "unlimited"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Cache on Disk</div>
                <div className={cacheOnDisk ? "text-foreground" : "text-muted-foreground"}>
                  {cacheOnDisk ? "Yes" : "No"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Max Fresh Time</div>
                <div className="text-foreground">{settings.max_fresh_time || "3d"}</div>
              </div>
            </div>
          </div>

          {/* Parent Proxy */}
          {settings.parent_proxy && (
            <div className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <Server className="h-4 w-4 text-foreground" />
                <span className="font-medium text-foreground">Parent Proxy</span>
              </div>
              <code className="text-sm text-foreground">
                {settings.parent_proxy}:{settings.parent_proxy_port || "8080"}
              </code>
            </div>
          )}

          {/* Security */}
          <div className="flex gap-2">
            {settings.anonymous === "true" && (
              <span className="px-2 py-1 rounded text-xs bg-yellow-500/20 text-yellow-400 flex items-center gap-1">
                <Shield className="h-3 w-3" />
                Anonymous Mode
              </span>
            )}
            {settings.serialize_connections === "true" && (
              <span className="px-2 py-1 rounded text-xs bg-secondary text-foreground">
                Serialized Connections
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
