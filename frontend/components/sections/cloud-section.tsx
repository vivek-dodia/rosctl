"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cloud, Globe, Clock, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface CloudStatus {
  ddns_enabled?: string
  ddns_update_interval?: string
  update_time?: string
  public_address?: string
  public_address_ipv6?: string
  dns_name?: string
  status?: string
}

interface CloudSectionProps {
  deviceId: number
  refreshKey?: number
}

export function CloudSection({ deviceId }: CloudSectionProps) {
  const [cloud, setCloud] = useState<CloudStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/cloud/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setCloud(data as CloudStatus)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch cloud status")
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

  const isEnabled = cloud?.ddns_enabled === "true" || cloud?.ddns_enabled === "yes"
  const hasStatus = cloud?.status === "updated"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          MikroTik Cloud (DDNS)
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!cloud ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Cloud className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Cloud service not available</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className={`p-3 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
              <Cloud className={`h-6 w-6 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
            </div>
            <div className="flex-1">
              <div className="font-medium text-foreground">MikroTik Cloud DDNS</div>
              <div className="text-sm text-muted-foreground">
                Dynamic DNS service by MikroTik
              </div>
            </div>
            <span className={`px-3 py-1 rounded text-sm font-medium ${
              isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
            }`}>
              {isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          {isEnabled && (
            <>
              {/* DNS Name */}
              {cloud.dns_name && (
                <div className="p-4 bg-secondary rounded-lg mb-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Globe className="h-4 w-4 text-foreground" />
                    <span className="text-sm text-muted-foreground">DNS Name</span>
                    {hasStatus && <CheckCircle className="h-4 w-4 text-foreground ml-auto" />}
                  </div>
                  <code className="text-lg text-foreground font-mono">{cloud.dns_name}</code>
                </div>
              )}

              <div className="grid grid-cols-2 gap-4">
                {/* Public IPv4 */}
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">Public IPv4</div>
                  <code className="text-foreground font-mono">
                    {cloud.public_address || "Not available"}
                  </code>
                </div>

                {/* Public IPv6 */}
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">Public IPv6</div>
                  <code className="text-foreground font-mono text-xs">
                    {cloud.public_address_ipv6 || "Not available"}
                  </code>
                </div>

                {/* Update Interval */}
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-sm text-muted-foreground mb-1">Update Interval</div>
                  <div className="text-foreground">{cloud.ddns_update_interval || "auto"}</div>
                </div>

                {/* Last Update */}
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="flex items-center gap-1 text-sm text-muted-foreground mb-1">
                    <Clock className="h-3 w-3" />
                    Last Update
                  </div>
                  <div className="text-foreground">{cloud.update_time || "-"}</div>
                </div>
              </div>

              {/* Status */}
              {cloud.status && (
                <div className={`mt-4 p-3 rounded-lg flex items-center gap-2 ${
                  hasStatus ? "bg-card border border-border" : "bg-card border border-border"
                }`}>
                  {hasStatus ? (
                    <CheckCircle className="h-4 w-4 text-foreground" />
                  ) : (
                    <Clock className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className={`text-sm ${hasStatus ? "text-foreground" : "text-muted-foreground"}`}>
                    Status: {cloud.status}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
