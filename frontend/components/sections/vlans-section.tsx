"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Layers, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface VlanInterface {
  _index?: string
  name?: string
  mtu?: string
  mac_address?: string
  arp?: string
  vlan_id?: string
  interface?: string
  use_service_tag?: string
  running?: string
  disabled?: string
  comment?: string
}

interface VlansSectionProps {
  deviceId: number
  refreshKey?: number
}

export function VlansSection({ deviceId, refreshKey }: VlansSectionProps) {
  const [vlans, setVlans] = useState<VlanInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter vlans based on search query
  const filteredVlans = vlans.filter(vlan => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      vlan.name?.toLowerCase().includes(query) ||
      vlan.vlan_id?.toLowerCase().includes(query) ||
      vlan.interface?.toLowerCase().includes(query) ||
      vlan.mac_address?.toLowerCase().includes(query) ||
      vlan.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/vlan/print")
      if (result.success && result.data) {
        setVlans(result.data as VlanInterface[])
      } else {
        setError(result.error || "Failed to fetch VLANs")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch VLANs")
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

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(false)
    }
  }, [refreshKey, fetchData])

  const isRunning = (vlan: VlanInterface) => vlan.running === "true"
  const isDisabled = (vlan: VlanInterface) => vlan.disabled === "true"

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
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          VLANs ({filteredVlans.length}{searchQuery && ` of ${vlans.length}`})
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

      {filteredVlans.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No VLANs match "${searchQuery}"` : "No VLAN interfaces configured"}</p>
          {!searchQuery && <p className="text-sm mt-2">VLANs allow network segmentation on a single physical interface</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">VLAN ID</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredVlans.map((vlan, idx) => (
                  <tr
                    key={`${vlan.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(vlan) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{vlan._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{vlan.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        {vlan.vlan_id || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{vlan.interface || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{vlan.mtu || "1500"}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{vlan.mac_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isRunning(vlan)
                          ? "bg-green-500/20 text-green-400"
                          : "bg-secondary text-muted-foreground"
                      }`}>
                        {isRunning(vlan) ? "Running" : "Stopped"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground truncate max-w-32 block">
                        {vlan.comment || "-"}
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
