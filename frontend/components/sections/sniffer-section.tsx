"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Search, Network, HardDrive, Filter } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SnifferSettings {
  streaming_enabled?: string
  streaming_server?: string
  streaming_port?: string
  filter_interface?: string
  filter_ip_address?: string
  filter_ip_protocol?: string
  filter_port?: string
  filter_mac_address?: string
  filter_mac_protocol?: string
  filter_direction?: string
  filter_operator_between_entries?: string
  file_name?: string
  file_limit?: string
  memory_limit?: string
  only_headers?: string
  memory_scroll?: string
  running?: string
}

interface SnifferSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SnifferSection({ deviceId }: SnifferSectionProps) {
  const [settings, setSettings] = useState<SnifferSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/tool/sniffer/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setSettings(data as SnifferSettings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch sniffer settings")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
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

  const isRunning = settings?.running === "true"
  const isStreaming = settings?.streaming_enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Packet Sniffer
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!settings ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Search className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Packet sniffer not available</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Status Card */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isRunning ? "bg-secondary" : "bg-secondary"}`}>
                <Search className={`h-5 w-5 ${isRunning ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">Packet Capture</div>
                <div className="text-sm text-muted-foreground">
                  Network traffic analyzer
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isRunning ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isRunning ? "Running" : "Stopped"}
              </span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Memory Limit</div>
                <div className="text-foreground">{settings.memory_limit || "100KiB"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">File Limit</div>
                <div className="text-foreground">{settings.file_limit || "1000KiB"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Only Headers</div>
                <div className={settings.only_headers === "true" ? "text-foreground" : "text-muted-foreground"}>
                  {settings.only_headers === "true" ? "Yes" : "No"}
                </div>
              </div>
            </div>
          </div>

          {/* Streaming Settings */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <Network className="h-4 w-4 text-foreground" />
              <span className="font-medium text-foreground">Streaming</span>
              <span className={`ml-2 px-2 py-0.5 rounded text-xs ${
                isStreaming ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isStreaming ? "Enabled" : "Disabled"}
              </span>
            </div>

            {isStreaming && (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">Server</div>
                  <code className="text-foreground">{settings.streaming_server || "-"}</code>
                </div>
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">Port</div>
                  <div className="text-foreground">{settings.streaming_port || "37008"}</div>
                </div>
              </div>
            )}
          </div>

          {/* Filter Settings */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-2 mb-4">
              <Filter className="h-4 w-4 text-foreground" />
              <span className="font-medium text-foreground">Capture Filters</span>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Interface</div>
                <div className="text-foreground font-mono text-sm">{settings.filter_interface || "all"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">IP Address</div>
                <div className="text-foreground font-mono text-sm">{settings.filter_ip_address || "any"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">IP Protocol</div>
                <div className="text-foreground">{settings.filter_ip_protocol || "any"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Port</div>
                <div className="text-foreground">{settings.filter_port || "any"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">MAC Address</div>
                <div className="text-foreground font-mono text-sm">{settings.filter_mac_address || "any"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Direction</div>
                <div className="text-foreground">{settings.filter_direction || "any"}</div>
              </div>
            </div>
          </div>

          {/* File Storage */}
          {settings.file_name && (
            <div className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <HardDrive className="h-4 w-4 text-foreground" />
                <span className="font-medium text-foreground">File Storage</span>
              </div>
              <code className="text-sm text-foreground">{settings.file_name}</code>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
