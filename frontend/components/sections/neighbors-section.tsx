"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, MapPin, Network } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface NeighborData {
  _index?: string
  address?: string
  address4?: string
  address6?: string
  mac_address?: string
  interface?: string
  board?: string
  identity?: string
  platform?: string
  version?: string
  uptime?: string
  software_id?: string
  age?: string
  discovered_by?: string
}

interface NeighborsSectionProps {
  deviceId: number
  searchQuery?: string
}

export function NeighborsSection({ deviceId, searchQuery = "" }: NeighborsSectionProps) {
  const [neighbors, setNeighbors] = useState<NeighborData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filter neighbors based on search query
  const filteredNeighbors = neighbors.filter(neighbor => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      neighbor.identity?.toLowerCase().includes(query) ||
      neighbor.address?.toLowerCase().includes(query) ||
      neighbor.address4?.toLowerCase().includes(query) ||
      neighbor.mac_address?.toLowerCase().includes(query) ||
      neighbor.interface?.toLowerCase().includes(query) ||
      neighbor.platform?.toLowerCase().includes(query) ||
      neighbor.board?.toLowerCase().includes(query) ||
      neighbor.version?.toLowerCase().includes(query)
    )
  })

  const fetchNeighbors = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/neighbor/print detail")
      if (result.success && result.data) {
        setNeighbors(result.data as NeighborData[])
      } else {
        setError(result.error || "Failed to fetch neighbors")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch neighbors")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchNeighbors(false),
  })

  useEffect(() => {
    fetchNeighbors(true)
  }, [fetchNeighbors])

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
        <Button variant="outline" size="sm" onClick={fetchNeighbors}>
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
          Neighbors ({filteredNeighbors.length}{searchQuery && ` of ${neighbors.length}`})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchNeighbors(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {filteredNeighbors.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          {searchQuery ? `No neighbors match "${searchQuery}"` : "No neighbors discovered"}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredNeighbors.map((neighbor, idx) => (
            <div key={`${neighbor.mac_address}-${idx}`} className="bg-card rounded-lg p-4">
              <div className="flex items-start gap-3 mb-3">
                <div className="p-2 rounded-lg bg-foreground/10">
                  <Network className="h-5 w-5 text-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-foreground truncate">
                    {neighbor.identity || "Unknown Device"}
                  </h3>
                  <p className="text-xs text-muted-foreground">{neighbor.platform || neighbor.board || "-"}</p>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">IP:</span>
                  {neighbor.address || neighbor.address4 ? (
                    <code className="text-foreground bg-foreground/10 px-1.5 py-0.5 rounded text-xs">
                      {neighbor.address || neighbor.address4}
                    </code>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">MAC:</span>
                  <code className="text-xs text-muted-foreground">{neighbor.mac_address || "-"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Interface:</span>
                  <span className="text-foreground">{neighbor.interface || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Version:</span>
                  <span className="text-foreground">{neighbor.version || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Uptime:</span>
                  <span className="text-foreground">{neighbor.uptime || "-"}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
