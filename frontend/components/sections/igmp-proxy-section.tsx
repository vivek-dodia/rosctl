"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Radio, Network, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface IgmpProxyInterface {
  _index?: string
  interface?: string
  upstream?: string
  alternative_subnets?: string
  threshold?: string
  disabled?: string
}

interface IgmpProxyMfc {
  _index?: string
  group?: string
  source?: string
  incoming_interface?: string
  outgoing_interfaces?: string
}

interface IgmpProxySectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interfaces" | "mfc"

export function IgmpProxySection({ deviceId }: IgmpProxySectionProps) {
  const [interfaces, setInterfaces] = useState<IgmpProxyInterface[]>([])
  const [mfc, setMfc] = useState<IgmpProxyMfc[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interfaces")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interfaces") {
        const result = await api.executeCommand(deviceId, "/routing/igmp-proxy/interface/print")
        if (result.success && result.data) {
          setInterfaces(result.data as IgmpProxyInterface[])
        } else {
          setInterfaces([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/routing/igmp-proxy/mfc/print")
        if (result.success && result.data) {
          setMfc(result.data as IgmpProxyMfc[])
        } else {
          setMfc([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IGMP proxy data")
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
          IGMP Proxy ({activeTab === "interfaces" ? interfaces.length : mfc.length})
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
          onClick={() => setActiveTab("mfc")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "mfc" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Users className="h-4 w-4" />
          MFC ({mfc.length})
        </button>
      </div>

      {activeTab === "interfaces" ? (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Radio className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No IGMP proxy interfaces configured</p>
            <p className="text-sm mt-2">IGMP proxy enables multicast routing between networks</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Type</th>
                    <th className="p-4 text-left font-medium">Alternative Subnets</th>
                    <th className="p-4 text-left font-medium">Threshold</th>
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
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.upstream === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {iface.upstream === "true" ? "Upstream" : "Downstream"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.alternative_subnets || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.threshold || "1"}</span>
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
      ) : (
        mfc.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No multicast forwarding entries</p>
            <p className="text-sm mt-2">Active multicast groups will appear here</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Group</th>
                    <th className="p-4 text-left font-medium">Source</th>
                    <th className="p-4 text-left font-medium">Incoming</th>
                    <th className="p-4 text-left font-medium">Outgoing</th>
                  </tr>
                </thead>
                <tbody>
                  {mfc.map((entry, idx) => (
                    <tr key={`${entry.group}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{entry.group || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{entry.source || "*"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.incoming_interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{entry.outgoing_interfaces || "-"}</span>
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
