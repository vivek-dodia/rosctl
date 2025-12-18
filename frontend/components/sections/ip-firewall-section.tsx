"use client"

import { useEffect, useState, useCallback } from "react"
import { Shield, ShieldOff, Loader2, RefreshCw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface FirewallRuleData {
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
  comment?: string
  disabled?: string
  bytes?: string
  packets?: string
  connection_state?: string
}

interface IpFirewallSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "filter" | "nat" | "mangle"

export function IpFirewallSection({ deviceId, refreshKey }: IpFirewallSectionProps) {
  const [rules, setRules] = useState<FirewallRuleData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("filter")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter rules based on search query
  const filteredRules = rules.filter(rule => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      rule.chain?.toLowerCase().includes(query) ||
      rule.action?.toLowerCase().includes(query) ||
      rule.protocol?.toLowerCase().includes(query) ||
      rule.src_address?.toLowerCase().includes(query) ||
      rule.dst_address?.toLowerCase().includes(query) ||
      rule.src_port?.toLowerCase().includes(query) ||
      rule.dst_port?.toLowerCase().includes(query) ||
      rule.in_interface?.toLowerCase().includes(query) ||
      rule.out_interface?.toLowerCase().includes(query) ||
      rule.comment?.toLowerCase().includes(query)
    )
  })

  const tabs: { id: TabType; label: string; command: string }[] = [
    { id: "filter", label: "Filter Rules", command: "/ip/firewall/filter/print detail" },
    { id: "nat", label: "NAT", command: "/ip/firewall/nat/print detail" },
    { id: "mangle", label: "Mangle", command: "/ip/firewall/mangle/print detail" },
  ]

  const fetchRules = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const tabConfig = tabs.find(t => t.id === tab)
      const result = await api.executeCommand(deviceId, tabConfig?.command || tabs[0].command)
      if (result.success && result.data) {
        setRules(result.data as FirewallRuleData[])
      } else {
        setError(result.error || "Failed to fetch firewall rules")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch firewall rules")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchRules(activeTab, false),
  })

  useEffect(() => {
    fetchRules(activeTab, true)
  }, [fetchRules, activeTab])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchRules(activeTab, false)
    }
  }, [refreshKey, fetchRules, activeTab])

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab)
  }

  const formatBytes = (bytes?: string) => {
    if (!bytes) return "0 B"
    const num = parseInt(bytes)
    if (isNaN(num)) return bytes
    if (num < 1024) return `${num} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
    return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
  }

  const isDisabled = (rule: FirewallRuleData) => rule.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchRules()}>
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
          IP Firewall ({filteredRules.length}{searchQuery && ` of ${rules.length}`} rules)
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
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Chain</th>
                <th className="p-4 text-left font-medium">Action</th>
                <th className="p-4 text-left font-medium">Protocol</th>
                <th className="p-4 text-left font-medium">Src. Address</th>
                <th className="p-4 text-left font-medium">Dst. Address</th>
                <th className="p-4 text-left font-medium">Dst. Port</th>
                <th className="p-4 text-left font-medium">Comment</th>
                <th className="p-4 text-left font-medium">Bytes</th>
              </tr>
            </thead>
            <tbody>
              {filteredRules.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-muted-foreground">
                    {searchQuery ? `No rules match "${searchQuery}"` : `No ${activeTab} rules found`}
                  </td>
                </tr>
              ) : (
                filteredRules.map((rule, idx) => (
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
                      <span className="text-sm text-foreground capitalize">{rule.chain || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          rule.action === "accept"
                            ? "bg-secondary text-foreground"
                            : rule.action === "drop" || rule.action === "reject"
                            ? "bg-destructive/10 text-destructive"
                            : rule.action === "masquerade" || rule.action === "src-nat" || rule.action === "dst-nat"
                            ? "bg-foreground/10 text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {rule.action === "accept" ? (
                          <Shield className="h-3 w-3" />
                        ) : rule.action === "drop" || rule.action === "reject" ? (
                          <ShieldOff className="h-3 w-3" />
                        ) : null}
                        {rule.action || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule.protocol || "any"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule.src_address || "any"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule.dst_address || "any"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{rule.dst_port || "any"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground italic max-w-[200px] truncate block">
                        {rule.comment || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{formatBytes(rule.bytes)}</span>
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
