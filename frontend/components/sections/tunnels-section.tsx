"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Waypoints, ArrowLeftRight, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface EoipTunnel {
  _index?: string
  name?: string
  mtu?: string
  mac_address?: string
  local_address?: string
  remote_address?: string
  tunnel_id?: string
  running?: string
  disabled?: string
  comment?: string
}

interface GreTunnel {
  _index?: string
  name?: string
  mtu?: string
  local_address?: string
  remote_address?: string
  dscp?: string
  clamp_tcp_mss?: string
  dont_fragment?: string
  allow_fast_path?: string
  running?: string
  disabled?: string
  comment?: string
}

interface IpipTunnel {
  _index?: string
  name?: string
  mtu?: string
  local_address?: string
  remote_address?: string
  dscp?: string
  clamp_tcp_mss?: string
  running?: string
  disabled?: string
  comment?: string
}

interface TunnelsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "eoip" | "gre" | "ipip"

export function TunnelsSection({ deviceId, refreshKey }: TunnelsSectionProps) {
  const [eoipTunnels, setEoipTunnels] = useState<EoipTunnel[]>([])
  const [greTunnels, setGreTunnels] = useState<GreTunnel[]>([])
  const [ipipTunnels, setIpipTunnels] = useState<IpipTunnel[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("eoip")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filterTunnel = (tunnel: EoipTunnel | GreTunnel | IpipTunnel) => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      tunnel.name?.toLowerCase().includes(query) ||
      tunnel.local_address?.toLowerCase().includes(query) ||
      tunnel.remote_address?.toLowerCase().includes(query) ||
      tunnel.comment?.toLowerCase().includes(query)
    )
  }

  const filteredEoipTunnels = eoipTunnels.filter(filterTunnel)
  const filteredGreTunnels = greTunnels.filter(filterTunnel)
  const filteredIpipTunnels = ipipTunnels.filter(filterTunnel)

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "eoip") {
        const result = await api.executeCommand(deviceId, "/interface/eoip/print")
        if (result.success && result.data) {
          setEoipTunnels(result.data as EoipTunnel[])
        } else {
          setError(result.error || "Failed to fetch EoIP tunnels")
        }
      } else if (tab === "gre") {
        const result = await api.executeCommand(deviceId, "/interface/gre/print")
        if (result.success && result.data) {
          setGreTunnels(result.data as GreTunnel[])
        } else {
          setError(result.error || "Failed to fetch GRE tunnels")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/ipip/print")
        if (result.success && result.data) {
          setIpipTunnels(result.data as IpipTunnel[])
        } else {
          setError(result.error || "Failed to fetch IPIP tunnels")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch tunnels")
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

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(activeTab, false)
    }
  }, [refreshKey, fetchData, activeTab])

  const isRunning = (tunnel: EoipTunnel | GreTunnel | IpipTunnel) => tunnel.running === "true"
  const isDisabled = (tunnel: EoipTunnel | GreTunnel | IpipTunnel) => tunnel.disabled === "true"

  const getCurrentTunnels = () => {
    switch (activeTab) {
      case "eoip": return filteredEoipTunnels
      case "gre": return filteredGreTunnels
      case "ipip": return filteredIpipTunnels
    }
  }

  const getTotalTunnels = () => {
    switch (activeTab) {
      case "eoip": return eoipTunnels.length
      case "gre": return greTunnels.length
      case "ipip": return ipipTunnels.length
    }
  }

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

  const tunnels = getCurrentTunnels()

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Tunnels ({tunnels.length}{searchQuery && ` of ${getTotalTunnels()}`})
        </h2>
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("eoip")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "eoip" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Waypoints className="h-4 w-4" />
          EoIP
        </button>
        <button
          onClick={() => setActiveTab("gre")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "gre" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ArrowLeftRight className="h-4 w-4" />
          GRE
        </button>
        <button
          onClick={() => setActiveTab("ipip")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "ipip" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <ArrowLeftRight className="h-4 w-4" />
          IPIP
        </button>
      </div>

      {tunnels.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Waypoints className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No tunnels match "${searchQuery}"` : `No ${activeTab.toUpperCase()} tunnels configured`}</p>
          {!searchQuery && <p className="text-sm mt-2">
            {activeTab === "eoip" && "EoIP creates Layer 2 tunnels over IP"}
            {activeTab === "gre" && "GRE encapsulates packets for point-to-point links"}
            {activeTab === "ipip" && "IPIP creates simple IP-over-IP tunnels"}
          </p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Local</th>
                  <th className="p-4 text-left font-medium">Remote</th>
                  {activeTab === "eoip" && <th className="p-4 text-left font-medium">Tunnel ID</th>}
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {tunnels.map((tunnel, idx) => (
                  <tr
                    key={`${tunnel.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(tunnel) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{tunnel._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Waypoints className="h-4 w-4 text-muted-foreground" />
                        <span className="text-sm font-medium text-foreground">{tunnel.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{tunnel.local_address || "auto"}</code>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{tunnel.remote_address || "-"}</code>
                    </td>
                    {activeTab === "eoip" && (
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {(tunnel as EoipTunnel).tunnel_id || "-"}
                        </span>
                      </td>
                    )}
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{tunnel.mtu || "auto"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isRunning(tunnel)
                          ? "bg-secondary text-foreground"
                          : "bg-secondary text-muted-foreground"
                      }`}>
                        {isRunning(tunnel) ? "Running" : "Stopped"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground truncate max-w-32 block">
                        {tunnel.comment || "-"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
