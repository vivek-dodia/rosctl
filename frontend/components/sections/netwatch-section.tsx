"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Activity, CheckCircle, XCircle, Clock, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface NetwatchHost {
  _index?: string
  host?: string
  type?: string
  interval?: string
  timeout?: string
  status?: string
  since?: string
  up_script?: string
  down_script?: string
  disabled?: string
  comment?: string
}

interface NetwatchSectionProps {
  deviceId: number
  refreshKey?: number
}

export function NetwatchSection({ deviceId, refreshKey }: NetwatchSectionProps) {
  const [hosts, setHosts] = useState<NetwatchHost[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredHosts = hosts.filter(host => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      host.host?.toLowerCase().includes(query) ||
      host.status?.toLowerCase().includes(query) ||
      host.type?.toLowerCase().includes(query) ||
      host.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/tool/netwatch/print")
      if (result.success && result.data) {
        setHosts(result.data as NetwatchHost[])
      } else {
        setError(result.error || "Failed to fetch netwatch hosts")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch netwatch hosts")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000,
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

  const getStatusIcon = (status: string | undefined) => {
    switch (status) {
      case "up": return <CheckCircle className="h-4 w-4 text-foreground" />
      case "down": return <XCircle className="h-4 w-4 text-muted-foreground" />
      default: return <Clock className="h-4 w-4 text-muted-foreground" />
    }
  }

  const getStatusColor = (status: string | undefined) => {
    switch (status) {
      case "up": return "bg-secondary text-foreground"
      case "down": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const upCount = hosts.filter(h => h.status === "up").length
  const downCount = hosts.filter(h => h.status === "down").length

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
          Netwatch ({filteredHosts.length}{searchQuery && ` of ${hosts.length}`} hosts)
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
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{hosts.length}</div>
          <div className="text-sm text-muted-foreground">Total Hosts</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{upCount}</div>
          <div className="text-sm text-muted-foreground">Up</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-muted-foreground">{downCount}</div>
          <div className="text-sm text-muted-foreground">Down</div>
        </div>
      </div>

      {filteredHosts.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Activity className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No hosts match "${searchQuery}"` : "No netwatch hosts configured"}</p>
          {!searchQuery && <p className="text-sm mt-2">Netwatch monitors host reachability and runs scripts on state changes</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Host</th>
                  <th className="p-4 text-left font-medium">Type</th>
                  <th className="p-4 text-left font-medium">Interval</th>
                  <th className="p-4 text-left font-medium">Since</th>
                  <th className="p-4 text-left font-medium">Scripts</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredHosts.map((host, idx) => (
                  <tr
                    key={`${host.host}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      host.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getStatusIcon(host.status)}
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(host.status)}`}>
                          {host.status || "unknown"}
                        </span>
                      </div>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{host.host || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        {host.type || "icmp"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{host.interval || "10s"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{host.since || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-1">
                        {host.up_script && (
                          <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">up</span>
                        )}
                        {host.down_script && (
                          <span className="px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">down</span>
                        )}
                        {!host.up_script && !host.down_script && (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground truncate max-w-32 block">
                        {host.comment || "-"}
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
