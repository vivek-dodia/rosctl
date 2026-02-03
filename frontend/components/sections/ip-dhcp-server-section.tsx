"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Server, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface DhcpServerData {
  _index?: string
  name?: string
  interface?: string
  address_pool?: string
  lease_time?: string
  disabled?: string
  invalid?: string
  dynamic?: string
}

interface DhcpLeaseData {
  _index?: string
  address?: string
  mac_address?: string
  client_id?: string
  host_name?: string
  server?: string
  status?: string
  expires_after?: string
  last_seen?: string
  dynamic?: string
  disabled?: string
  blocked?: string
  comment?: string
}

interface IpDhcpServerSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "servers" | "leases"

export function IpDhcpServerSection({ deviceId, refreshKey }: IpDhcpServerSectionProps) {
  const [servers, setServers] = useState<DhcpServerData[]>([])
  const [leases, setLeases] = useState<DhcpLeaseData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("servers")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredServers = servers.filter(server => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      server.name?.toLowerCase().includes(query) ||
      server.interface?.toLowerCase().includes(query) ||
      server.address_pool?.toLowerCase().includes(query)
    )
  })

  const filteredLeases = leases.filter(lease => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      lease.address?.toLowerCase().includes(query) ||
      lease.mac_address?.toLowerCase().includes(query) ||
      lease.host_name?.toLowerCase().includes(query) ||
      lease.server?.toLowerCase().includes(query) ||
      lease.comment?.toLowerCase().includes(query)
    )
  })

  const tabs: { id: TabType; label: string; command: string }[] = [
    { id: "servers", label: "DHCP Servers", command: "/ip/dhcp-server/print detail" },
    { id: "leases", label: "Leases", command: "/ip/dhcp-server/lease/print detail" },
  ]

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const tabConfig = tabs.find((t) => t.id === tab)
      const result = await api.executeCommand(deviceId, tabConfig?.command || tabs[0].command)
      if (result.success && result.data) {
        if (tab === "servers") {
          setServers(result.data as DhcpServerData[])
        } else {
          setLeases(result.data as DhcpLeaseData[])
        }
      } else {
        setError(result.error || "Failed to fetch DHCP data")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch DHCP data")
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

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab)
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
        <Button variant="outline" size="sm" onClick={() => fetchData()}>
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
          DHCP Server ({activeTab === "servers" ? filteredServers.length : filteredLeases.length}{searchQuery && ` of ${activeTab === "servers" ? servers.length : leases.length}`} {activeTab})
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
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === "servers" ? (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">Address Pool</th>
                  <th className="p-4 text-left font-medium">Lease Time</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredServers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? `No servers match "${searchQuery}"` : "No DHCP servers configured"}
                    </td>
                  </tr>
                ) : (
                  filteredServers.map((server, idx) => (
                    <tr
                      key={`${server.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        server.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Server className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{server.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{server.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server.address_pool || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{server.lease_time || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            server.disabled === "true"
                              ? "bg-destructive/10 text-destructive"
                              : "bg-secondary text-foreground"
                          }`}
                        >
                          {server.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Address</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Hostname</th>
                  <th className="p-4 text-left font-medium">Server</th>
                  <th className="p-4 text-left font-medium">Expires</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeases.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? `No leases match "${searchQuery}"` : "No DHCP leases found"}
                    </td>
                  </tr>
                ) : (
                  filteredLeases.map((lease, idx) => (
                    <tr
                      key={`${lease.address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        lease.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{lease._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded">
                          {lease.address || "-"}
                        </code>
                      </td>
                      <td className="p-4">
                        {lease.mac_address ? (
                          <MacAddress mac={lease.mac_address} className="text-muted-foreground" />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{lease.host_name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{lease.server || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{lease.expires_after || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            lease.status === "bound"
                              ? "bg-secondary text-foreground"
                              : lease.status === "waiting"
                              ? "bg-secondary text-muted-foreground"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {lease.status || "unknown"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
