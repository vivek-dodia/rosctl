"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Clock, Server, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface NtpClient {
  enabled?: string
  mode?: string
  servers?: string
  freq_drift?: string
  poll_interval?: string
  status?: string
  synced_server?: string
  synced_stratum?: string
  system_offset?: string
}

interface SystemNtpSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemNtpSection({ deviceId }: SystemNtpSectionProps) {
  const [ntp, setNtp] = useState<NtpClient | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/ntp/client/print")
      if (result.success && result.data) {
        const ntpData = Array.isArray(result.data) ? result.data[0] : result.data
        setNtp(ntpData as NtpClient)
      } else {
        setError(result.error || "Failed to fetch NTP settings")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch NTP settings")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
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

  const isEnabled = ntp?.enabled === "true"
  const isSynced = ntp?.status === "synchronized"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">NTP Client</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Status Card */}
      <div className="bg-card rounded-lg p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className={`p-3 rounded-lg ${isSynced ? "bg-secondary" : "bg-secondary"}`}>
            <Clock className={`h-6 w-6 ${isSynced ? "text-foreground" : "text-muted-foreground"}`} />
          </div>
          <div>
            <div className="text-xl font-medium text-foreground">
              {isEnabled ? (isSynced ? "Synchronized" : "Not Synchronized") : "Disabled"}
            </div>
            <div className="text-sm text-muted-foreground">
              {ntp?.synced_server && `Synced with ${ntp.synced_server}`}
            </div>
          </div>
          <span className={`ml-auto px-3 py-1 rounded text-sm font-medium ${
            isEnabled
              ? isSynced ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              : "bg-secondary text-muted-foreground"
          }`}>
            {isEnabled ? (isSynced ? "Synced" : "Waiting") : "Off"}
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <div className="text-sm text-muted-foreground">Mode</div>
            <div className="text-foreground font-medium">{ntp?.mode || "unicast"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Servers</div>
            <div className="text-foreground font-medium truncate">{ntp?.servers || "none"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Stratum</div>
            <div className="text-foreground font-medium">{ntp?.synced_stratum || "-"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Offset</div>
            <div className="text-foreground font-medium">{ntp?.system_offset || "-"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Poll Interval</div>
            <div className="text-foreground font-medium">{ntp?.poll_interval || "-"}</div>
          </div>
          <div>
            <div className="text-sm text-muted-foreground">Frequency Drift</div>
            <div className="text-foreground font-medium">{ntp?.freq_drift || "-"}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
