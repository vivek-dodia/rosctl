"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Link2, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface BondingInterface {
  _index?: string
  name?: string
  mtu?: string
  mac_address?: string
  arp?: string
  mode?: string
  slaves?: string
  primary?: string
  link_monitoring?: string
  arp_interval?: string
  mii_interval?: string
  running?: string
  disabled?: string
  comment?: string
}

interface BondingSectionProps {
  deviceId: number
  refreshKey?: number
}

export function BondingSection({ deviceId, refreshKey }: BondingSectionProps) {
  const [bonds, setBonds] = useState<BondingInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredBonds = bonds.filter(bond => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      bond.name?.toLowerCase().includes(query) ||
      bond.mode?.toLowerCase().includes(query) ||
      bond.slaves?.toLowerCase().includes(query) ||
      bond.mac_address?.toLowerCase().includes(query) ||
      bond.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/bonding/print")
      if (result.success && result.data) {
        setBonds(result.data as BondingInterface[])
      } else {
        setError(result.error || "Failed to fetch bonding interfaces")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bonding interfaces")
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

  const isRunning = (bond: BondingInterface) => bond.running === "true"
  const isDisabled = (bond: BondingInterface) => bond.disabled === "true"

  const getModeColor = (mode: string | undefined) => {
    switch (mode) {
      case "802.3ad": return "bg-secondary text-foreground"
      case "balance-rr": return "bg-secondary text-foreground"
      case "active-backup": return "bg-secondary text-foreground"
      case "balance-xor": return "bg-secondary text-foreground"
      case "broadcast": return "bg-secondary text-foreground"
      case "balance-tlb": return "bg-secondary text-foreground"
      case "balance-alb": return "bg-secondary text-foreground"
      default: return "bg-secondary text-muted-foreground"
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
          Bonding ({filteredBonds.length}{searchQuery && ` of ${bonds.length}`})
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

      {filteredBonds.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Link2 className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No bonds match "${searchQuery}"` : "No bonding interfaces configured"}</p>
          {!searchQuery && <p className="text-sm mt-2">Bonding combines multiple interfaces for redundancy or increased throughput</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Mode</th>
                  <th className="p-4 text-left font-medium">Slaves</th>
                  <th className="p-4 text-left font-medium">Primary</th>
                  <th className="p-4 text-left font-medium">Link Monitor</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredBonds.map((bond, idx) => (
                  <tr
                    key={`${bond.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(bond) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{bond._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Link2 className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{bond.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getModeColor(bond.mode)}`}>
                        {bond.mode || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{bond.slaves || "none"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{bond.primary || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">
                        {bond.link_monitoring || "none"}
                        {bond.mii_interval && ` (${bond.mii_interval})`}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{bond.mtu || "1500"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isRunning(bond)
                          ? "bg-secondary text-foreground"
                          : "bg-secondary text-muted-foreground"
                      }`}>
                        {isRunning(bond) ? "Running" : "Stopped"}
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
