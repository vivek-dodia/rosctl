"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Eye, Clock, AlertTriangle, CheckCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WatchdogSettings {
  watchdog_timer?: string
  watch_address?: string
  ping_timeout?: string
  ping_start_after_boot?: string
  startup_delay?: string
  auto_send_supout?: string
  automatic_supout?: string
  auto_supout?: string
  no_ping_delay?: string
}

interface WatchdogSectionProps {
  deviceId: number
  refreshKey?: number
}

export function WatchdogSection({ deviceId }: WatchdogSectionProps) {
  const [settings, setSettings] = useState<WatchdogSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/watchdog/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setSettings(data as WatchdogSettings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch watchdog settings")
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

  const hwWatchdogEnabled = settings?.watchdog_timer === "true" || settings?.watchdog_timer === "yes"
  const pingWatchdogEnabled = !!settings?.watch_address

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Watchdog
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!settings ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Eye className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Watchdog settings not available</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Hardware Watchdog */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${hwWatchdogEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <Eye className={`h-5 w-5 ${hwWatchdogEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">Hardware Watchdog</div>
                <div className="text-sm text-muted-foreground">
                  Automatic reboot on system freeze
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                hwWatchdogEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {hwWatchdogEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            {hwWatchdogEnabled && (
              <div className="p-3 bg-card border border-border rounded-lg flex items-center gap-2">
                <CheckCircle className="h-4 w-4 text-foreground" />
                <span className="text-sm text-muted-foreground">
                  System will auto-reboot if it becomes unresponsive
                </span>
              </div>
            )}
          </div>

          {/* Ping Watchdog */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${pingWatchdogEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <Clock className={`h-5 w-5 ${pingWatchdogEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">Ping Watchdog</div>
                <div className="text-sm text-muted-foreground">
                  Reboot if target becomes unreachable
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                pingWatchdogEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {pingWatchdogEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            {pingWatchdogEnabled ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">Watch Address</div>
                  <code className="text-foreground font-mono">{settings.watch_address}</code>
                </div>
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">Ping Timeout</div>
                  <div className="text-foreground">{settings.ping_timeout || "60s"}</div>
                </div>
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">Start After Boot</div>
                  <div className="text-foreground">{settings.ping_start_after_boot || "5m"}</div>
                </div>
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground">No Ping Delay</div>
                  <div className="text-foreground">{settings.no_ping_delay || "5m"}</div>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-secondary rounded-lg text-center text-muted-foreground">
                <p className="text-sm">Set a watch address to enable ping watchdog</p>
              </div>
            )}
          </div>

          {/* Support Output */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-secondary">
                <AlertTriangle className="h-5 w-5 text-yellow-400" />
              </div>
              <div>
                <div className="font-medium text-foreground">Auto Support Output</div>
                <div className="text-sm text-muted-foreground">
                  {settings.auto_send_supout === "true" || settings.automatic_supout === "true" || settings.auto_supout === "true"
                    ? "Automatically generates supout.rif on critical errors"
                    : "Manual support output generation"}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
