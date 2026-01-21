"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface FirewallRawRule {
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
  connection_state?: string
  connection_nat_state?: string
  bytes?: string
  packets?: string
  disabled?: string
  comment?: string
}

interface FirewallRawSectionProps {
  deviceId: number
  refreshKey?: number
}

function formatBytes(bytes: string | undefined): string {
  if (!bytes) return "0 B"
  const num = parseInt(bytes)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`
  return `${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function FirewallRawSection({ deviceId }: FirewallRawSectionProps) {
  const [rules, setRules] = useState<FirewallRawRule[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/firewall/raw/print")
      if (result.success && result.data) {
        setRules(result.data as FirewallRawRule[])
      } else {
        setRules([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch raw rules")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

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

  const getActionColor = (action: string) => {
    switch (action?.toLowerCase()) {
      case "accept": return "bg-secondary text-foreground"
      case "drop": return "bg-secondary text-muted-foreground"
      case "notrack": return "bg-secondary text-foreground"
      default: return "bg-secondary text-foreground"
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Firewall Raw ({rules.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card border border-border rounded-lg p-3 flex items-center gap-2">
        <Zap className="h-4 w-4 text-muted-foreground" />
        <span className="text-sm text-muted-foreground">Raw rules bypass connection tracking for high-performance filtering</span>
      </div>

      {rules.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No raw firewall rules</p>
          <p className="text-sm mt-2">Raw rules process packets before connection tracking</p>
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
                  <th className="p-4 text-left font-medium">Src Address</th>
                  <th className="p-4 text-left font-medium">Dst Address</th>
                  <th className="p-4 text-left font-medium">Packets/Bytes</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule, idx) => (
                  <tr
                    key={`${rule.chain}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      rule.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                        {rule.chain || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${getActionColor(rule.action || "")}`}>
                        {rule.action || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule.protocol || "any"}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">
                        {rule.src_address || "any"}
                        {rule.src_port && `:${rule.src_port}`}
                      </code>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">
                        {rule.dst_address || "any"}
                        {rule.dst_port && `:${rule.dst_port}`}
                      </code>
                    </td>
                    <td className="p-4">
                      <div className="text-sm">
                        <span className="text-muted-foreground">{rule.packets || "0"} pkts</span>
                        <span className="text-muted-foreground/50 mx-1">/</span>
                        <span className="text-foreground">{formatBytes(rule.bytes)}</span>
                      </div>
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
