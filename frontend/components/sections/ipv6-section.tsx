"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface IPv6Address {
  _index?: string
  address?: string
  interface?: string
  advertise?: string
  disabled?: string
  invalid?: string
  dynamic?: string
  link_local?: string
  eui_64?: string
}

interface IPv6Route {
  _index?: string
  dst_address?: string
  gateway?: string
  gateway_status?: string
  distance?: string
  scope?: string
  target_scope?: string
  disabled?: string
  active?: string
  dynamic?: string
  static?: string
}

interface IPv6SectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "addresses" | "routes"

export function IPv6Section({ deviceId }: IPv6SectionProps) {
  const [addresses, setAddresses] = useState<IPv6Address[]>([])
  const [routes, setRoutes] = useState<IPv6Route[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("addresses")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "addresses") {
        const result = await api.executeCommand(deviceId, "/ipv6/address/print")
        if (result.success && result.data) {
          setAddresses(result.data as IPv6Address[])
        } else {
          setError(result.error || "Failed to fetch IPv6 addresses")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ipv6/route/print")
        if (result.success && result.data) {
          setRoutes(result.data as IPv6Route[])
        } else {
          setError(result.error || "Failed to fetch IPv6 routes")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IPv6 data")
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

  const isDynamic = (entry: IPv6Address | IPv6Route) => entry.dynamic === "true"
  const isDisabled = (entry: IPv6Address | IPv6Route) => entry.disabled === "true"
  const isActive = (route: IPv6Route) => route.active === "true"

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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          IPv6 ({activeTab === "addresses" ? addresses.length : routes.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("addresses")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "addresses" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Addresses
        </button>
        <button
          onClick={() => setActiveTab("routes")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "routes" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Routes
        </button>
      </div>

      {activeTab === "addresses" ? (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Address</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">Type</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {addresses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      No IPv6 addresses found
                    </td>
                  </tr>
                ) : (
                  addresses.map((addr, idx) => (
                    <tr
                      key={`${addr.address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(addr) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{addr._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Globe2 className="h-4 w-4 text-foreground" />
                          <code className="text-sm text-foreground">{addr.address || "-"}</code>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{addr.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex gap-1">
                          {isDynamic(addr) && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                              Dynamic
                            </span>
                          )}
                          {addr.link_local === "true" && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                              Link-Local
                            </span>
                          )}
                          {addr.eui_64 === "true" && (
                            <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                              EUI-64
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(addr) ? "bg-secondary text-muted-foreground" : "bg-secondary text-foreground"
                        }`}>
                          {isDisabled(addr) ? "Disabled" : "Active"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Destination</th>
                  <th className="p-4 text-left font-medium">Gateway</th>
                  <th className="p-4 text-left font-medium">Distance</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {routes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      No IPv6 routes found
                    </td>
                  </tr>
                ) : (
                  routes.map((route, idx) => (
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
                        <code className="text-sm text-foreground">{route.dst_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{route.gateway || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{route.distance || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isActive(route) ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                        }`}>
                          {isActive(route) ? "Active" : "Inactive"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
