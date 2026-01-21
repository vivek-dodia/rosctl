"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Route, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface RouteData {
  _index?: string
  dst_address?: string
  gateway?: string
  distance?: string
  scope?: string
  target_scope?: string
  routing_table?: string
  pref_src?: string
  vrf_interface?: string
  immediate_gw?: string
  active?: string
  dynamic?: string
  static?: string
  disabled?: string
  comment?: string
}

interface IpRoutesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function IpRoutesSection({ deviceId, refreshKey }: IpRoutesSectionProps) {
  const [routes, setRoutes] = useState<RouteData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter routes based on search query
  const filteredRoutes = routes.filter(route => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      route.dst_address?.toLowerCase().includes(query) ||
      route.gateway?.toLowerCase().includes(query) ||
      route.routing_table?.toLowerCase().includes(query) ||
      route.pref_src?.toLowerCase().includes(query) ||
      route.immediate_gw?.toLowerCase().includes(query) ||
      route.comment?.toLowerCase().includes(query)
    )
  })

  const fetchRoutes = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/route/print detail")
      if (result.success && result.data) {
        setRoutes(result.data as RouteData[])
      } else {
        setError(result.error || "Failed to fetch routes")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routes")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchRoutes(false),
  })

  useEffect(() => {
    fetchRoutes(true)
  }, [fetchRoutes])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchRoutes(false)
    }
  }, [refreshKey, fetchRoutes])

  const isActive = (route: RouteData) => route.active === "true"
  const isDynamic = (route: RouteData) => route.dynamic === "true"
  const isDisabled = (route: RouteData) => route.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchRoutes()}>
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
          IP Routes ({filteredRoutes.length}{searchQuery && ` of ${routes.length}`})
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

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Dst. Address</th>
                <th className="p-4 text-left font-medium">Gateway</th>
                <th className="p-4 text-left font-medium">Distance</th>
                <th className="p-4 text-left font-medium">Routing Table</th>
                <th className="p-4 text-left font-medium">Pref. Src</th>
                <th className="p-4 text-left font-medium">Type</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoutes.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    {searchQuery ? `No routes match "${searchQuery}"` : "No routes found"}
                  </td>
                </tr>
              ) : (
                filteredRoutes.map((route, idx) => (
                  <tr
                    key={`${route.dst_address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(route) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{route._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Route className="h-4 w-4 text-muted-foreground" />
                        <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded">
                          {route.dst_address || "0.0.0.0/0"}
                        </code>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{route.gateway || route.immediate_gw || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{route.distance || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{route.routing_table || "main"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{route.pref_src || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isDynamic(route)
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}
                      >
                        {isDynamic(route) ? "Dynamic" : "Static"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(route)
                            ? "bg-secondary text-muted-foreground"
                            : isActive(route)
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {isDisabled(route) ? "Disabled" : isActive(route) ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
