"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface DhcpClientData {
  _index?: string
  interface?: string
  address?: string
  gateway?: string
  dhcp_server?: string
  primary_dns?: string
  secondary_dns?: string
  status?: string
  expires_after?: string
  use_peer_dns?: string
  use_peer_ntp?: string
  add_default_route?: string
  disabled?: string
  invalid?: string
  dynamic?: string
  comment?: string
}

interface IpDhcpClientSectionProps {
  deviceId: number
  refreshKey?: number
}

export function IpDhcpClientSection({ deviceId, refreshKey }: IpDhcpClientSectionProps) {
  const [clients, setClients] = useState<DhcpClientData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredClients = clients.filter(client => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      client.interface?.toLowerCase().includes(query) ||
      client.address?.toLowerCase().includes(query) ||
      client.gateway?.toLowerCase().includes(query) ||
      client.dhcp_server?.toLowerCase().includes(query) ||
      client.primary_dns?.toLowerCase().includes(query) ||
      client.comment?.toLowerCase().includes(query)
    )
  })

  const fetchClients = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/dhcp-client/print detail")
      if (result.success && result.data) {
        setClients(result.data as DhcpClientData[])
      } else {
        setError(result.error || "Failed to fetch DHCP clients")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch DHCP clients")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchClients(false),
  })

  useEffect(() => {
    fetchClients(true)
  }, [fetchClients])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchClients(false)
    }
  }, [refreshKey, fetchClients])

  const isDisabled = (client: DhcpClientData) => client.disabled === "true"

  const getStatusColor = (status?: string) => {
    switch (status) {
      case "bound":
        return "bg-secondary text-foreground"
      case "searching":
        return "bg-secondary text-muted-foreground"
      case "requesting":
        return "bg-foreground/10 text-foreground"
      case "stopped":
        return "bg-destructive/10 text-destructive"
      default:
        return "bg-secondary text-muted-foreground"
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
        <Button variant="outline" size="sm" onClick={() => fetchClients()}>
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
          DHCP Clients ({filteredClients.length}{searchQuery && ` of ${clients.length}`})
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
                <th className="p-4 text-left font-medium">Interface</th>
                <th className="p-4 text-left font-medium">Address</th>
                <th className="p-4 text-left font-medium">Gateway</th>
                <th className="p-4 text-left font-medium">DHCP Server</th>
                <th className="p-4 text-left font-medium">DNS</th>
                <th className="p-4 text-left font-medium">Expires</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredClients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-muted-foreground">
                    {searchQuery ? `No clients match "${searchQuery}"` : "No DHCP clients configured"}
                  </td>
                </tr>
              ) : (
                filteredClients.map((client, idx) => (
                  <tr
                    key={`${client.interface}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(client) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{client._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Globe className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{client.interface || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      {client.address ? (
                        <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded">
                          {client.address}
                        </code>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{client.gateway || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{client.dhcp_server || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-col gap-0.5">
                        {client.primary_dns && (
                          <span className="text-sm text-muted-foreground">{client.primary_dns}</span>
                        )}
                        {client.secondary_dns && (
                          <span className="text-xs text-muted-foreground">{client.secondary_dns}</span>
                        )}
                        {!client.primary_dns && !client.secondary_dns && (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{client.expires_after || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(client.status)}`}>
                        {client.status || "unknown"}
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
