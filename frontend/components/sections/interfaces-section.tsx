"use client"

import { useEffect, useState, useCallback, Fragment } from "react"
import { ChevronsUpDown, Network, Wifi, Loader2, RefreshCw, Activity, ChevronDown, Search, X } from "lucide-react"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { InterfaceTrafficInline } from "@/components/interface-traffic-inline"

interface InterfaceData {
  _index?: string
  name?: string
  default_name?: string
  type?: string
  mtu?: string
  actual_mtu?: string
  mac_address?: string
  running?: string | boolean
  disabled?: string | boolean
  comment?: string
  last_link_up_time?: string
  last_link_down_time?: string
  link_downs?: string
  // Enriched from bridge port data
  bridge?: string
  pvid?: string
  frame_types?: string
}

interface BridgePortData {
  interface?: string
  bridge?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  hw?: string
}

interface InterfacesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function InterfacesSection({ deviceId, refreshKey }: InterfacesSectionProps) {
  const [interfaces, setInterfaces] = useState<InterfaceData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedInterfaces, setExpandedInterfaces] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState("")

  // Filter interfaces based on search query
  const filteredInterfaces = interfaces.filter(iface => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      iface.name?.toLowerCase().includes(query) ||
      iface.default_name?.toLowerCase().includes(query) ||
      iface.type?.toLowerCase().includes(query) ||
      iface.mac_address?.toLowerCase().includes(query) ||
      iface.comment?.toLowerCase().includes(query) ||
      iface.bridge?.toLowerCase().includes(query) ||
      iface.pvid?.toLowerCase().includes(query)
    )
  })

  const fetchInterfaces = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      // Fetch interfaces and bridge ports in parallel
      const [interfacesResult, bridgePortsResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/print detail"),
        api.executeCommand(deviceId, "/interface/bridge/port/print detail")
      ])

      if (interfacesResult.success && interfacesResult.data) {
        const interfacesData = interfacesResult.data as InterfaceData[]

        // Create a map of interface name -> bridge port data
        const bridgePortMap = new Map<string, BridgePortData>()
        if (bridgePortsResult.success && bridgePortsResult.data) {
          const bridgePorts = bridgePortsResult.data as BridgePortData[]
          bridgePorts.forEach(port => {
            if (port.interface) {
              bridgePortMap.set(port.interface, port)
            }
          })
        }

        // Enrich interface data with bridge port info
        const enrichedInterfaces = interfacesData.map(iface => {
          const bridgePort = iface.name ? bridgePortMap.get(iface.name) : undefined
          if (bridgePort) {
            return {
              ...iface,
              bridge: bridgePort.bridge,
              pvid: bridgePort.pvid,
              frame_types: bridgePort.frame_types
            }
          }
          return iface
        })

        setInterfaces(enrichedInterfaces)
      } else {
        setError(interfacesResult.error || "Failed to fetch interfaces")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch interfaces")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchInterfaces(false),
  })

  useEffect(() => {
    fetchInterfaces(true)
  }, [fetchInterfaces])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchInterfaces(false)
    }
  }, [refreshKey, fetchInterfaces])

  const getInterfaceIcon = (type?: string) => {
    if (type === "wlan" || type === "wireless") {
      return <Wifi className="h-4 w-4 text-foreground" />
    }
    return <Network className="h-4 w-4 text-muted-foreground" />
  }

  const isRunning = (iface: InterfaceData) => iface.running === "true" || iface.running === true
  const isDisabled = (iface: InterfaceData) => iface.disabled === "true" || iface.disabled === true

  const toggleTrafficChart = (interfaceName: string) => {
    setExpandedInterfaces(prev => {
      const newSet = new Set(prev)
      if (newSet.has(interfaceName)) {
        newSet.delete(interfaceName)
      } else {
        newSet.add(interfaceName)
      }
      return newSet
    })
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
      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchInterfaces(true)}>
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
          Interfaces ({filteredInterfaces.length}{searchQuery && ` of ${interfaces.length}`})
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

      {filteredInterfaces.length === 0 && searchQuery ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <p>No interfaces match "{searchQuery}"</p>
        </div>
      ) : (
      <div className="bg-card rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Name
                  <ChevronsUpDown className="h-4 w-4" />
                </div>
              </th>
              <th className="p-4 text-left font-medium">Type</th>
              <th className="p-4 text-left font-medium">Status</th>
              <th className="p-4 text-left font-medium">Bridge</th>
              <th className="p-4 text-left font-medium">PVID</th>
              <th className="p-4 text-left font-medium">MAC Address</th>
              <th className="p-4 text-left font-medium">MTU</th>
              <th className="p-4 text-left font-medium">Link Downs</th>
              <th className="p-4 text-left font-medium w-20">Traffic</th>
            </tr>
          </thead>
          <tbody>
            {filteredInterfaces.map((iface, idx) => {
              const isExpanded = iface.name ? expandedInterfaces.has(iface.name) : false
              const canExpand = iface.name && isRunning(iface)

              return (
                <Fragment key={iface.name || idx}>
                  <tr
                    className={`border-b border-border hover:bg-secondary transition-colors ${
                      isDisabled(iface) ? "opacity-50" : ""
                    } ${isExpanded ? "bg-secondary/50" : ""}`}
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getInterfaceIcon(iface.type)}
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">{iface.name || "-"}</span>
                          {iface.comment && (
                            <span className="text-xs text-muted-foreground">{iface.comment}</span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground capitalize">{iface.type || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(iface)
                            ? "bg-secondary text-muted-foreground"
                            : isRunning(iface)
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {isDisabled(iface) ? "disabled" : isRunning(iface) ? "up" : "down"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.bridge || "-"}</span>
                    </td>
                    <td className="p-4">
                      {iface.pvid ? (
                        <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {iface.pvid}
                        </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{iface.mac_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.actual_mtu || iface.mtu || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.link_downs || "0"}</span>
                    </td>
                    <td className="p-4">
                      {canExpand && (
                        <button
                          onClick={() => toggleTrafficChart(iface.name!)}
                          className={`p-1.5 rounded-md transition-colors ${
                            isExpanded
                              ? "text-foreground bg-secondary"
                              : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                          }`}
                          title={isExpanded ? "Hide traffic" : "View traffic"}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <Activity className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                  {/* Expanded traffic chart row */}
                  {isExpanded && iface.name && (
                    <tr>
                      <td colSpan={9} className="p-0">
                        <InterfaceTrafficInline
                          deviceId={deviceId}
                          interfaceName={iface.name}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  )
}
