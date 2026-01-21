"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Network, Tag, Route, Layers } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface MplsInterface {
  _index?: string
  interface?: string
  mpls_mtu?: string
  disabled?: string
}

interface MplsLdpInterface {
  _index?: string
  interface?: string
  accept_dynamic_neighbors?: string
  transport_address?: string
  disabled?: string
}

interface MplsForwardingTable {
  _index?: string
  label?: string
  vrf?: string
  prefix?: string
  nexthop?: string
  interface?: string
  ldp?: string
  vpls?: string
  traffic_eng?: string
  type?: string
}

interface MplsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interfaces" | "ldp" | "forwarding"

export function MplsSection({ deviceId }: MplsSectionProps) {
  const [interfaces, setInterfaces] = useState<MplsInterface[]>([])
  const [ldpInterfaces, setLdpInterfaces] = useState<MplsLdpInterface[]>([])
  const [forwardingTable, setForwardingTable] = useState<MplsForwardingTable[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interfaces")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interfaces") {
        const result = await api.executeCommand(deviceId, "/mpls/interface/print")
        if (result.success && result.data) {
          setInterfaces(result.data as MplsInterface[])
        } else {
          setInterfaces([])
        }
      } else if (tab === "ldp") {
        const result = await api.executeCommand(deviceId, "/mpls/ldp/interface/print")
        if (result.success && result.data) {
          setLdpInterfaces(result.data as MplsLdpInterface[])
        } else {
          setLdpInterfaces([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/mpls/forwarding-table/print")
        if (result.success && result.data) {
          setForwardingTable(result.data as MplsForwardingTable[])
        } else {
          setForwardingTable([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch MPLS data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const getCurrentCount = () => {
    switch (activeTab) {
      case "interfaces": return interfaces.length
      case "ldp": return ldpInterfaces.length
      case "forwarding": return forwardingTable.length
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          MPLS ({getCurrentCount()})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("interfaces")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "interfaces" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Interfaces
        </button>
        <button
          onClick={() => setActiveTab("ldp")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "ldp" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Tag className="h-4 w-4" />
          LDP
        </button>
        <button
          onClick={() => setActiveTab("forwarding")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "forwarding" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Route className="h-4 w-4" />
          Forwarding
        </button>
      </div>

      {activeTab === "interfaces" && (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No MPLS interfaces configured</p>
            <p className="text-sm mt-2">MPLS enables high-performance packet switching</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">MPLS MTU</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.mpls_mtu || "1508"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "ldp" && (
        ldpInterfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Tag className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No LDP interfaces configured</p>
            <p className="text-sm mt-2">LDP automatically distributes labels in MPLS networks</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Transport Address</th>
                    <th className="p-4 text-left font-medium">Dynamic Neighbors</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ldpInterfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Tag className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{iface.transport_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.accept_dynamic_neighbors === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {iface.accept_dynamic_neighbors === "true" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "forwarding" && (
        forwardingTable.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Route className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No MPLS forwarding entries</p>
            <p className="text-sm mt-2">Label switching entries will appear here when MPLS is active</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium">Label</th>
                    <th className="p-4 text-left font-medium">Prefix</th>
                    <th className="p-4 text-left font-medium">Nexthop</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {forwardingTable.map((entry, idx) => (
                    <tr key={`${entry.label}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {entry.label || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{entry.prefix || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{entry.nexthop || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{entry.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">
                          {entry.ldp === "true" ? "LDP" : entry.vpls === "true" ? "VPLS" : entry.traffic_eng === "true" ? "TE" : entry.type || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
