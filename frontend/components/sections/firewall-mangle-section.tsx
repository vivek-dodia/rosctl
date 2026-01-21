"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Tag, ArrowDownUp, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface MangleRule {
  _index?: string
  chain?: string
  action?: string
  protocol?: string
  src_address?: string
  dst_address?: string
  src_port?: string
  dst_port?: string
  in_interface?: string
  out_interface?: string
  new_packet_mark?: string
  new_connection_mark?: string
  new_routing_mark?: string
  passthrough?: string
  comment?: string
  disabled?: string
  bytes?: string
  packets?: string
}

interface FirewallMangleSectionProps {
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

export function FirewallMangleSection({ deviceId, refreshKey }: FirewallMangleSectionProps) {
  const [rules, setRules] = useState<MangleRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedChain, setSelectedChain] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/firewall/mangle/print")
      if (result.success && result.data) {
        setRules(result.data as MangleRule[])
      } else {
        setError(result.error || "Failed to fetch mangle rules")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch mangle rules")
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

  const chains: string[] = ["all", ...Array.from(new Set(rules.map(r => r.chain).filter((v): v is string => Boolean(v))))]
  const filteredRules = rules.filter(rule => {
    const chainMatch = selectedChain === "all" || rule.chain === selectedChain
    if (!chainMatch) return false
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      rule.chain?.toLowerCase().includes(query) ||
      rule.action?.toLowerCase().includes(query) ||
      rule.protocol?.toLowerCase().includes(query) ||
      rule.src_address?.toLowerCase().includes(query) ||
      rule.dst_address?.toLowerCase().includes(query) ||
      rule.new_packet_mark?.toLowerCase().includes(query) ||
      rule.new_connection_mark?.toLowerCase().includes(query) ||
      rule.new_routing_mark?.toLowerCase().includes(query) ||
      rule.comment?.toLowerCase().includes(query)
    )
  })

  const isDisabled = (rule: MangleRule) => rule.disabled === "true"

  const getActionColor = (action: string | undefined) => {
    switch (action) {
      case "mark-packet": return "bg-secondary text-foreground"
      case "mark-connection": return "bg-secondary text-foreground"
      case "mark-routing": return "bg-secondary text-foreground"
      case "change-mss": return "bg-secondary text-foreground"
      case "change-ttl": return "bg-secondary text-foreground"
      case "passthrough": return "bg-secondary text-foreground"
      case "accept": return "bg-secondary text-foreground"
      case "jump": return "bg-secondary text-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const getChainColor = (chain: string | undefined) => {
    switch (chain) {
      case "prerouting": return "bg-secondary text-foreground"
      case "input": return "bg-secondary text-foreground"
      case "forward": return "bg-secondary text-foreground"
      case "output": return "bg-secondary text-foreground"
      case "postrouting": return "bg-secondary text-foreground"
      default: return "bg-secondary text-muted-foreground"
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Mangle ({filteredRules.length}{searchQuery && ` of ${rules.filter(r => selectedChain === "all" || r.chain === selectedChain).length}`} rules)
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

      {chains.length > 1 && (
        <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit flex-wrap">
          {chains.map(chain => (
            <button
              key={chain}
              onClick={() => setSelectedChain(chain)}
              className={`px-3 py-1.5 text-sm rounded-lg transition-colors ${
                selectedChain === chain ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {chain === "all" ? "All Chains" : chain}
            </button>
          ))}
        </div>
      )}

      {filteredRules.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Tag className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No rules match "${searchQuery}"` : "No mangle rules configured"}</p>
          {!searchQuery && <p className="text-sm mt-2">Mangle rules are used for packet marking and QoS</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Chain</th>
                  <th className="p-4 text-left font-medium">Action</th>
                  <th className="p-4 text-left font-medium">Protocol</th>
                  <th className="p-4 text-left font-medium">Src/Dst</th>
                  <th className="p-4 text-left font-medium">Mark</th>
                  <th className="p-4 text-left font-medium">Bytes</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredRules.map((rule, idx) => (
                  <tr
                    key={`${rule._index}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(rule) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getChainColor(rule.chain)}`}>
                        {rule.chain || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getActionColor(rule.action)}`}>
                        {rule.action || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{rule.protocol || "all"}</span>
                    </td>
                    <td className="p-4">
                      <div className="text-sm">
                        <div className="text-muted-foreground">
                          {rule.src_address || "any"} → {rule.dst_address || "any"}
                        </div>
                        {(rule.src_port || rule.dst_port) && (
                          <div className="text-xs text-muted-foreground/70">
                            :{rule.src_port || "*"} → :{rule.dst_port || "*"}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="text-sm space-y-0.5">
                        {rule.new_packet_mark && (
                          <div className="text-foreground">pkt: {rule.new_packet_mark}</div>
                        )}
                        {rule.new_connection_mark && (
                          <div className="text-foreground">conn: {rule.new_connection_mark}</div>
                        )}
                        {rule.new_routing_mark && (
                          <div className="text-foreground">route: {rule.new_routing_mark}</div>
                        )}
                        {!rule.new_packet_mark && !rule.new_connection_mark && !rule.new_routing_mark && (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{formatBytes(rule.bytes)}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground truncate max-w-32 block">
                        {rule.comment || "-"}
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
