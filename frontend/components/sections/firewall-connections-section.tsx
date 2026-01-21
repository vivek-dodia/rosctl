"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cable, ArrowRight, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface Connection {
  _index?: string
  protocol?: string
  src_address?: string
  dst_address?: string
  tcp_state?: string
  timeout?: string
  connection_mark?: string
  connection_type?: string
  assured?: string
  confirmed?: string
  dying?: string
  seen_reply?: string
  fasttrack?: string
  orig_bytes?: string
  repl_bytes?: string
  orig_packets?: string
  repl_packets?: string
}

interface FirewallConnectionsSectionProps {
  deviceId: number
  refreshKey?: number
}

function formatBytes(bytes: string | undefined): string {
  if (!bytes) return "0"
  const num = parseInt(bytes, 10)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
  return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export function FirewallConnectionsSection({ deviceId, refreshKey }: FirewallConnectionsSectionProps) {
  const [connections, setConnections] = useState<Connection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedProtocol, setSelectedProtocol] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/firewall/connection/print")
      if (result.success && result.data) {
        setConnections(result.data as Connection[])
      } else {
        setError(result.error || "Failed to fetch connections")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch connections")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000, // Faster refresh for connections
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

  const protocols: string[] = ["all", ...Array.from(new Set(connections.map(c => c.protocol).filter((v): v is string => Boolean(v))))]
  const filteredConnections = connections.filter(conn => {
    const protocolMatch = selectedProtocol === "all" || conn.protocol === selectedProtocol
    if (!protocolMatch) return false
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      conn.protocol?.toLowerCase().includes(query) ||
      conn.src_address?.toLowerCase().includes(query) ||
      conn.dst_address?.toLowerCase().includes(query) ||
      conn.tcp_state?.toLowerCase().includes(query) ||
      conn.connection_mark?.toLowerCase().includes(query) ||
      conn.connection_type?.toLowerCase().includes(query)
    )
  })

  const getProtocolColor = (protocol: string | undefined) => {
    switch (protocol) {
      case "tcp": return "bg-secondary text-foreground"
      case "udp": return "bg-secondary text-foreground"
      case "icmp": return "bg-secondary text-muted-foreground"
      case "gre": return "bg-secondary text-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const getTcpStateColor = (state: string | undefined) => {
    switch (state) {
      case "established": return "text-foreground"
      case "time-wait": return "text-muted-foreground"
      case "close-wait": return "text-muted-foreground"
      case "syn-sent": return "text-muted-foreground"
      case "syn-received": return "text-muted-foreground"
      case "fin-wait-1":
      case "fin-wait-2": return "text-muted-foreground"
      case "close": return "text-muted-foreground"
      default: return "text-muted-foreground"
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
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  // Count by protocol
  const protocolCounts = connections.reduce((acc, conn) => {
    const proto = conn.protocol || "other"
    acc[proto] = (acc[proto] || 0) + 1
    return acc
  }, {} as Record<string, number>)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Active Connections ({filteredConnections.length}{searchQuery && ` of ${connections.filter(c => selectedProtocol === "all" || c.protocol === selectedProtocol).length}`})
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

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{connections.length}</div>
          <div className="text-sm text-muted-foreground">Total</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{protocolCounts["tcp"] || 0}</div>
          <div className="text-sm text-muted-foreground">TCP</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-foreground">{protocolCounts["udp"] || 0}</div>
          <div className="text-sm text-muted-foreground">UDP</div>
        </div>
        <div className="bg-card rounded-lg p-3">
          <div className="text-2xl font-bold text-muted-foreground">{protocolCounts["icmp"] || 0}</div>
          <div className="text-sm text-muted-foreground">ICMP</div>
        </div>
      </div>

      {protocols.length > 1 && (
        <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit flex-wrap">
          {protocols.map(proto => (
            <button
              key={proto}
              onClick={() => setSelectedProtocol(proto)}
              className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
                selectedProtocol === proto ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {proto === "all" ? "All" : proto.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {filteredConnections.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Cable className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No connections match "${searchQuery}"` : "No active connections"}</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Protocol</th>
                  <th className="p-4 text-left font-medium">Source</th>
                  <th className="p-4 text-left font-medium"></th>
                  <th className="p-4 text-left font-medium">Destination</th>
                  <th className="p-4 text-left font-medium">State</th>
                  <th className="p-4 text-left font-medium">Timeout</th>
                  <th className="p-4 text-left font-medium">TX/RX</th>
                  <th className="p-4 text-left font-medium">Mark</th>
                </tr>
              </thead>
              <tbody>
                {filteredConnections.slice(0, 100).map((conn, idx) => (
                  <tr
                    key={`${conn.src_address}-${conn.dst_address}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getProtocolColor(conn.protocol)}`}>
                        {conn.protocol?.toUpperCase() || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{conn.src_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{conn.dst_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className={`text-sm font-medium ${getTcpStateColor(conn.tcp_state)}`}>
                        {conn.tcp_state || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{conn.timeout || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="text-sm">
                        <span className="text-muted-foreground">↓{formatBytes(conn.repl_bytes)}</span>
                        <span className="text-muted-foreground mx-1">/</span>
                        <span className="text-muted-foreground">↑{formatBytes(conn.orig_bytes)}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{conn.connection_mark || "-"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredConnections.length > 100 && (
              <div className="p-4 text-center text-muted-foreground text-sm border-t border-border">
                Showing first 100 of {filteredConnections.length} connections
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
