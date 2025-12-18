"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Key, Server, CheckCircle, XCircle, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface RadiusServer {
  _index?: string
  address?: string
  secret?: string
  service?: string
  called_id?: string
  domain?: string
  realm?: string
  timeout?: string
  accounting_port?: string
  authentication_port?: string
  disabled?: string
  comment?: string
}

interface RadiusIncoming {
  accept?: string
  port?: string
}

interface RadiusSectionProps {
  deviceId: number
  refreshKey?: number
}

export function RadiusSection({ deviceId, refreshKey }: RadiusSectionProps) {
  const [servers, setServers] = useState<RadiusServer[]>([])
  const [incoming, setIncoming] = useState<RadiusIncoming | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredServers = servers.filter(server => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      server.address?.toLowerCase().includes(query) ||
      server.service?.toLowerCase().includes(query) ||
      server.domain?.toLowerCase().includes(query) ||
      server.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [serversResult, incomingResult] = await Promise.all([
        api.executeCommand(deviceId, "/radius/print"),
        api.executeCommand(deviceId, "/radius/incoming/print")
      ])

      if (serversResult.success && serversResult.data) {
        setServers(serversResult.data as RadiusServer[])
      }
      if (incomingResult.success && incomingResult.data) {
        const data = Array.isArray(incomingResult.data) ? incomingResult.data[0] : incomingResult.data
        setIncoming(data as RadiusIncoming)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch RADIUS config")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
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
          RADIUS ({filteredServers.length}{searchQuery && ` of ${servers.length}`} servers)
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

      {/* Incoming Settings */}
      {incoming && (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${incoming.accept === "true" ? "bg-green-500/20" : "bg-secondary"}`}>
              <Server className={`h-5 w-5 ${incoming.accept === "true" ? "text-green-400" : "text-muted-foreground"}`} />
            </div>
            <div>
              <div className="font-medium text-foreground">Incoming Requests</div>
              <div className="text-sm text-muted-foreground">
                Port: {incoming.port || "1812"}
              </div>
            </div>
            <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
              incoming.accept === "true" ? "bg-green-500/20 text-green-400" : "bg-secondary text-muted-foreground"
            }`}>
              {incoming.accept === "true" ? "Accepting" : "Disabled"}
            </span>
          </div>
        </div>
      )}

      {filteredServers.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Key className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No servers match "${searchQuery}"` : "No RADIUS servers configured"}</p>
          {!searchQuery && <p className="text-sm mt-2">RADIUS is used for centralized authentication</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Address</th>
                  <th className="p-4 text-left font-medium">Service</th>
                  <th className="p-4 text-left font-medium">Auth Port</th>
                  <th className="p-4 text-left font-medium">Acct Port</th>
                  <th className="p-4 text-left font-medium">Timeout</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredServers.map((server, idx) => (
                  <tr
                    key={`${server.address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      server.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{server._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Key className="h-4 w-4 text-foreground" />
                        <code className="text-sm text-foreground">{server.address || "-"}</code>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex flex-wrap gap-1">
                        {(server.service || "login,hotspot,ppp,wireless").split(",").map(svc => (
                          <span key={svc} className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                            {svc}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{server.authentication_port || "1812"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{server.accounting_port || "1813"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{server.timeout || "300ms"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        server.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-green-500/20 text-green-400"
                      }`}>
                        {server.disabled === "true" ? "Disabled" : "Enabled"}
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
