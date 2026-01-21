"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Network, Globe, Server } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface DhcpNetwork {
  _index?: string
  address?: string
  gateway?: string
  netmask?: string
  dns_server?: string
  domain?: string
  wins_server?: string
  ntp_server?: string
  caps_manager?: string
  dhcp_option?: string
  dhcp_option_set?: string
  next_server?: string
  boot_file_name?: string
  comment?: string
}

interface DhcpNetworksSectionProps {
  deviceId: number
  refreshKey?: number
}

export function DhcpNetworksSection({ deviceId }: DhcpNetworksSectionProps) {
  const [networks, setNetworks] = useState<DhcpNetwork[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/dhcp-server/network/print")
      if (result.success && result.data) {
        setNetworks(result.data as DhcpNetwork[])
      } else {
        setNetworks([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch DHCP networks")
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
          DHCP Networks ({networks.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {networks.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No DHCP networks configured</p>
          <p className="text-sm mt-2">Networks define settings sent to DHCP clients</p>
        </div>
      ) : (
        <div className="space-y-3">
          {networks.map((network, idx) => (
            <div key={`${network.address}-${idx}`} className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-3 mb-3">
                <Network className="h-5 w-5 text-foreground" />
                <div>
                  <div className="font-medium text-foreground font-mono">{network.address || "-"}</div>
                  {network.comment && (
                    <div className="text-sm text-muted-foreground">{network.comment}</div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                <div className="p-2 bg-secondary rounded flex items-center gap-2">
                  <Globe className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <div className="text-muted-foreground text-xs">Gateway</div>
                    <div className="text-foreground font-mono">{network.gateway || "-"}</div>
                  </div>
                </div>
                <div className="p-2 bg-secondary rounded flex items-center gap-2">
                  <Server className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <div className="text-muted-foreground text-xs">DNS Server</div>
                    <div className="text-foreground font-mono">{network.dns_server || "-"}</div>
                  </div>
                </div>
                {network.domain && (
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Domain</div>
                    <div className="text-foreground">{network.domain}</div>
                  </div>
                )}
                {network.ntp_server && (
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">NTP Server</div>
                    <div className="text-foreground font-mono">{network.ntp_server}</div>
                  </div>
                )}
                {network.wins_server && (
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">WINS Server</div>
                    <div className="text-foreground font-mono">{network.wins_server}</div>
                  </div>
                )}
                {network.next_server && (
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Next Server (PXE)</div>
                    <div className="text-foreground font-mono">{network.next_server}</div>
                  </div>
                )}
              </div>

              {(network.dhcp_option || network.dhcp_option_set || network.boot_file_name) && (
                <div className="flex flex-wrap gap-2 mt-3">
                  {network.dhcp_option && (
                    <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                      Options: {network.dhcp_option}
                    </span>
                  )}
                  {network.dhcp_option_set && (
                    <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                      Option Set: {network.dhcp_option_set}
                    </span>
                  )}
                  {network.boot_file_name && (
                    <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                      Boot: {network.boot_file_name}
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
