"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Users, Clock, CheckCircle, XCircle, AlertCircle, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface DhcpLease {
  _index?: string
  address?: string
  mac_address?: string
  client_id?: string
  host_name?: string
  server?: string
  status?: string
  expires_after?: string
  last_seen?: string
  active_address?: string
  active_mac_address?: string
  blocked?: string
  disabled?: string
  dynamic?: string
  comment?: string
}

interface DhcpLeasesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function DhcpLeasesSection({ deviceId, refreshKey }: DhcpLeasesSectionProps) {
  const [leases, setLeases] = useState<DhcpLease[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<"all" | "bound" | "waiting">("all")
  const [searchQuery, setSearchQuery] = useState("")

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/dhcp-server/lease/print")
      if (result.success && result.data) {
        setLeases(result.data as DhcpLease[])
      } else {
        setError(result.error || "Failed to fetch DHCP leases")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch DHCP leases")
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

  // Apply both status filter and search query
  const filteredLeases = leases.filter(lease => {
    // Status filter
    if (filter === "bound" && lease.status !== "bound") return false
    if (filter === "waiting" && lease.status !== "waiting") return false

    // Search filter
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      lease.address?.toLowerCase().includes(query) ||
      lease.mac_address?.toLowerCase().includes(query) ||
      lease.host_name?.toLowerCase().includes(query) ||
      lease.server?.toLowerCase().includes(query) ||
      lease.comment?.toLowerCase().includes(query) ||
      lease.active_address?.toLowerCase().includes(query)
    )
  })

  const getStatusIcon = (status: string | undefined) => {
    switch (status) {
      case "bound": return <CheckCircle className="h-4 w-4 text-foreground" />
      case "waiting": return <Clock className="h-4 w-4 text-muted-foreground" />
      default: return <AlertCircle className="h-4 w-4 text-muted-foreground" />
    }
  }

  const getStatusColor = (status: string | undefined) => {
    switch (status) {
      case "bound": return "bg-secondary text-foreground"
      case "waiting": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  // Stats
  const boundCount = leases.filter(l => l.status === "bound").length
  const waitingCount = leases.filter(l => l.status === "waiting").length
  const staticCount = leases.filter(l => l.dynamic !== "true").length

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
          DHCP Leases ({filteredLeases.length}{(searchQuery || filter !== "all") && ` of ${leases.length}`})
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

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{leases.length}</div>
          <div className="text-sm text-muted-foreground">Total</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{boundCount}</div>
          <div className="text-sm text-muted-foreground">Bound</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-muted-foreground">{waitingCount}</div>
          <div className="text-sm text-muted-foreground">Waiting</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{staticCount}</div>
          <div className="text-sm text-muted-foreground">Static</div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        {(["all", "bound", "waiting"] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors capitalize ${
              filter === f ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {filteredLeases.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No leases match "${searchQuery}"` : "No DHCP leases found"}</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">IP Address</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Hostname</th>
                  <th className="p-4 text-left font-medium">Server</th>
                  <th className="p-4 text-left font-medium">Expires</th>
                  <th className="p-4 text-left font-medium">Type</th>
                </tr>
              </thead>
              <tbody>
                {filteredLeases.map((lease, idx) => (
                  <tr
                    key={`${lease.mac_address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      lease.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(lease.status)}
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(lease.status)}`}>
                          {lease.status || "unknown"}
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{lease.address || lease.active_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      {(lease.mac_address || lease.active_mac_address) ? (
                        <MacAddress mac={lease.mac_address || lease.active_mac_address || ""} className="text-muted-foreground" />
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
                      <span className="text-sm text-muted-foreground">{lease.expires_after || "never"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        lease.dynamic === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {lease.dynamic === "true" ? "Dynamic" : "Static"}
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
