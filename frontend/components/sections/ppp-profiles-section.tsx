"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, FileText, Settings } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface PppProfile {
  _index?: string
  name?: string
  local_address?: string
  remote_address?: string
  bridge?: string
  incoming_filter?: string
  outgoing_filter?: string
  address_list?: string
  dns_server?: string
  wins_server?: string
  change_tcp_mss?: string
  use_upnp?: string
  use_mpls?: string
  use_compression?: string
  use_encryption?: string
  only_one?: string
  rate_limit?: string
  comment?: string
  default?: string
}

interface PppProfilesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function PppProfilesSection({ deviceId }: PppProfilesSectionProps) {
  const [profiles, setProfiles] = useState<PppProfile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ppp/profile/print")
      if (result.success && result.data) {
        setProfiles(result.data as PppProfile[])
      } else {
        setProfiles([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch PPP profiles")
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          PPP Profiles ({profiles.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {profiles.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No PPP profiles configured</p>
          <p className="text-sm mt-2">Profiles define settings for PPP connections</p>
        </div>
      ) : (
        <div className="space-y-3">
          {profiles.map((profile, idx) => (
            <div key={`${profile.name}-${idx}`} className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-3 mb-3">
                <Settings className="h-5 w-5 text-foreground" />
                <div>
                  <div className="font-medium text-foreground flex items-center gap-2">
                    {profile.name || "unnamed"}
                    {profile.default === "true" && (
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">Default</span>
                    )}
                  </div>
                  {profile.comment && (
                    <div className="text-sm text-muted-foreground">{profile.comment}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                <div className="p-2 bg-secondary rounded">
                  <div className="text-muted-foreground text-xs">Local Address</div>
                  <div className="text-foreground">{profile.local_address || "-"}</div>
                </div>
                <div className="p-2 bg-secondary rounded">
                  <div className="text-muted-foreground text-xs">Remote Address</div>
                  <div className="text-foreground">{profile.remote_address || "-"}</div>
                </div>
                <div className="p-2 bg-secondary rounded">
                  <div className="text-muted-foreground text-xs">Rate Limit</div>
                  <div className="text-foreground">{profile.rate_limit || "unlimited"}</div>
                </div>
                <div className="p-2 bg-secondary rounded">
                  <div className="text-muted-foreground text-xs">Only One</div>
                  <div className="text-foreground">{profile.only_one || "default"}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 mt-3">
                {profile.use_encryption && profile.use_encryption !== "default" && (
                  <span className={`px-2 py-0.5 rounded text-xs ${
                    profile.use_encryption === "yes" || profile.use_encryption === "required"
                      ? "bg-secondary text-foreground"
                      : "bg-secondary text-muted-foreground"
                  }`}>
                    Encryption: {profile.use_encryption}
                  </span>
                )}
                {profile.use_compression && profile.use_compression !== "default" && (
                  <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                    Compression: {profile.use_compression}
                  </span>
                )}
                {profile.dns_server && (
                  <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                    DNS: {profile.dns_server}
                  </span>
                )}
                {profile.bridge && (
                  <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                    Bridge: {profile.bridge}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
