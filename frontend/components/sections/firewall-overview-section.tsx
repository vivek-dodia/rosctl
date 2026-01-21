"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Loader2, RefreshCw, Shield, ShieldOff, ArrowRightLeft, Cable, List, Layers, Filter, ArrowRight, AlertTriangle, TrendingUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { Sparkline } from "@/components/ui/sparkline"

interface FirewallRule {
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

interface NatRule {
  _index?: string
  chain?: string
  action?: string
  protocol?: string
  src_address?: string
  dst_address?: string
  dst_port?: string
  to_addresses?: string
  to_ports?: string
  comment?: string
  disabled?: string
  bytes?: string
}

interface Connection {
  _index?: string
  protocol?: string
  src_address?: string
  dst_address?: string
  tcp_state?: string
  timeout?: string
}

interface AddressList {
  _index?: string
  list?: string
  address?: string
  comment?: string
  disabled?: string
  dynamic?: string
}

interface FirewallOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "filter" | "nat" | "mangle" | "connections" | "address-lists"

const MAX_HISTORY_POINTS = 12

export function FirewallOverviewSection({ deviceId, onNavigate }: FirewallOverviewSectionProps) {
  const [filterRules, setFilterRules] = useState<FirewallRule[]>([])
  const [natRules, setNatRules] = useState<NatRule[]>([])
  const [mangleRules, setMangleRules] = useState<FirewallRule[]>([])
  const [connections, setConnections] = useState<Connection[]>([])
  const [addressLists, setAddressLists] = useState<AddressList[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")
  const [connectionHistory, setConnectionHistory] = useState<number[]>([])
  const connectionHistoryRef = useRef<number[]>([])

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [filterResult, natResult, mangleResult, connResult, addressResult] = await Promise.all([
        api.executeCommand(deviceId, "/ip/firewall/filter/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/firewall/nat/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/firewall/mangle/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/firewall/connection/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/firewall/address-list/print").catch(() => ({ success: false, data: [] })),
      ])

      setFilterRules(filterResult.success && filterResult.data ? filterResult.data as FirewallRule[] : [])
      setNatRules(natResult.success && natResult.data ? natResult.data as NatRule[] : [])
      setMangleRules(mangleResult.success && mangleResult.data ? mangleResult.data as FirewallRule[] : [])
      const connData = connResult.success && connResult.data ? connResult.data as Connection[] : []
      setConnections(connData)
      setAddressLists(addressResult.success && addressResult.data ? addressResult.data as AddressList[] : [])

      // Update connection history for trend display
      const newHistory = [...connectionHistoryRef.current, connData.length].slice(-MAX_HISTORY_POINTS)
      connectionHistoryRef.current = newHistory
      setConnectionHistory(newHistory)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch firewall data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAllData(false),
  })

  useEffect(() => {
    fetchAllData(true)
  }, [fetchAllData])

  // Calculate stats
  const filterEnabled = filterRules.filter(r => r.disabled !== "true").length
  const filterDisabled = filterRules.filter(r => r.disabled === "true").length
  const filterAccept = filterRules.filter(r => r.action === "accept" && r.disabled !== "true").length
  const filterDrop = filterRules.filter(r => (r.action === "drop" || r.action === "reject") && r.disabled !== "true").length

  const natEnabled = natRules.filter(r => r.disabled !== "true").length
  const srcnatCount = natRules.filter(r => r.chain === "srcnat").length
  const dstnatCount = natRules.filter(r => r.chain === "dstnat").length

  const mangleEnabled = mangleRules.filter(r => r.disabled !== "true").length

  const tcpConnections = connections.filter(c => c.protocol === "tcp").length
  const udpConnections = connections.filter(c => c.protocol === "udp").length

  const uniqueLists = [...new Set(addressLists.map(a => a.list))].length
  const addressListEnabled = addressLists.filter(a => a.disabled !== "true").length

  // Warnings for critical chains
  const disabledInputRules = filterRules.filter(r => r.chain === "input" && r.disabled === "true")
  const disabledForwardRules = filterRules.filter(r => r.chain === "forward" && r.disabled === "true")
  const hasDisabledCriticalRules = disabledInputRules.length > 0 || disabledForwardRules.length > 0

  // Connection trend calculation
  const connectionTrend = connectionHistory.length >= 2
    ? connectionHistory[connectionHistory.length - 1] - connectionHistory[connectionHistory.length - 2]
    : 0
  const connectionTrendPercent = connectionHistory.length >= 2 && connectionHistory[connectionHistory.length - 2] > 0
    ? Math.round((connectionTrend / connectionHistory[connectionHistory.length - 2]) * 100)
    : 0

  const getActionColor = (action: string | undefined) => {
    switch (action) {
      case "accept": return "bg-secondary text-foreground"
      case "drop":
      case "reject": return "bg-destructive/10 text-destructive"
      case "masquerade":
      case "src-nat":
      case "dst-nat": return "bg-foreground/10 text-foreground"
      case "mark-packet":
      case "mark-connection":
      case "mark-routing": return "bg-secondary text-foreground"
      case "passthrough": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
  }

  const getProtocolColor = (protocol: string | undefined) => {
    switch (protocol) {
      case "tcp": return "bg-secondary text-foreground"
      case "udp": return "bg-secondary text-foreground"
      case "icmp": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-muted-foreground"
    }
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
        <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Shield },
    { id: "filter", label: "Filter", icon: Filter },
    { id: "nat", label: "NAT", icon: ArrowRightLeft },
    { id: "mangle", label: "Mangle", icon: Layers },
    { id: "connections", label: "Connections", icon: Cable },
    { id: "address-lists", label: "Address Lists", icon: List },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Firewall Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <button
          onClick={() => setActiveTab("filter")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "filter" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${filterRules.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Filter Rules</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{filterEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {filterAccept} accept, {filterDrop} drop
          </div>
        </button>

        <button
          onClick={() => setActiveTab("nat")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "nat" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${natRules.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">NAT Rules</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{natEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {srcnatCount} srcnat, {dstnatCount} dstnat
          </div>
        </button>

        <button
          onClick={() => setActiveTab("mangle")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "mangle" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${mangleRules.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Mangle</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{mangleEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">active rules</div>
        </button>

        <button
          onClick={() => setActiveTab("connections")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "connections" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${connections.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
              <span className="text-sm text-muted-foreground">Connections</span>
            </div>
            {connectionHistory.length > 1 && (
              <Sparkline
                data={connectionHistory}
                width={48}
                height={20}
                color="currentColor"
                className="text-muted-foreground"
              />
            )}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-foreground">{connections.length}</span>
            {connectionTrend !== 0 && (
              <span className={`text-xs flex items-center gap-0.5 ${connectionTrend > 0 ? "text-muted-foreground" : "text-red-500"}`}>
                <TrendingUp className={`h-3 w-3 ${connectionTrend < 0 ? "rotate-180" : ""}`} />
                {connectionTrend > 0 ? "+" : ""}{connectionTrendPercent}%
              </span>
            )}
          </div>
          <div className="text-xs text-muted-foreground mt-1">
            {tcpConnections} tcp, {udpConnections} udp
          </div>
        </button>

        <button
          onClick={() => setActiveTab("address-lists")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "address-lists" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${addressLists.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Address Lists</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{addressListEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">{uniqueLists} lists</div>
        </button>
      </div>

      {/* Warnings Section */}
      {hasDisabledCriticalRules && (
        <div className="bg-card rounded-lg p-4 border border-border">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-foreground mb-1">Disabled Rules in Critical Chains</h4>
              <p className="text-sm text-muted-foreground mb-3">
                Some firewall rules in security-critical chains are disabled. Review these rules to ensure your network is protected.
              </p>
              <div className="flex flex-wrap gap-2">
                {disabledInputRules.length > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium">
                    {disabledInputRules.length} disabled in INPUT chain
                  </span>
                )}
                {disabledForwardRules.length > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium">
                    {disabledForwardRules.length} disabled in FORWARD chain
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filter Rules Section */}
      {(activeTab === "all" || activeTab === "filter") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Filter Rules</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-firewall")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {filterRules.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Shield className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No filter rules configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Chain</th>
                    <th className="p-3 text-left font-medium">Action</th>
                    <th className="p-3 text-left font-medium">Protocol</th>
                    <th className="p-3 text-left font-medium">Src Address</th>
                    <th className="p-3 text-left font-medium">Dst Address</th>
                    <th className="p-3 text-left font-medium">Bytes</th>
                  </tr>
                </thead>
                <tbody>
                  {filterRules.slice(0, activeTab === "all" ? 5 : undefined).map((rule, idx) => (
                    <tr
                      key={`filter-${rule._index}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        rule.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm text-foreground capitalize">{rule.chain || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${getActionColor(rule.action)}`}>
                          {rule.action === "accept" ? <Shield className="h-3 w-3" /> : rule.action === "drop" || rule.action === "reject" ? <ShieldOff className="h-3 w-3" /> : null}
                          {rule.action || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{rule.protocol || "any"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{rule.src_address || "any"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{rule.dst_address || "any"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{formatBytes(rule.bytes)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && filterRules.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("filter")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{filterRules.length - 5} more rules
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* NAT Rules Section */}
      {(activeTab === "all" || activeTab === "nat") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">NAT Rules</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("firewall-nat")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {natRules.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <ArrowRightLeft className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No NAT rules configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Chain</th>
                    <th className="p-3 text-left font-medium">Action</th>
                    <th className="p-3 text-left font-medium">Protocol</th>
                    <th className="p-3 text-left font-medium">Dst Port</th>
                    <th className="p-3 text-left font-medium">To Address</th>
                    <th className="p-3 text-left font-medium">To Port</th>
                  </tr>
                </thead>
                <tbody>
                  {natRules.slice(0, activeTab === "all" ? 5 : undefined).map((rule, idx) => (
                    <tr
                      key={`nat-${rule._index}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        rule.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {rule.chain || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getActionColor(rule.action)}`}>
                          {rule.action || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{rule.protocol || "any"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{rule.dst_port || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{rule.to_addresses || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{rule.to_ports || "-"}</code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && natRules.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("nat")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{natRules.length - 5} more rules
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mangle Rules Section */}
      {activeTab === "mangle" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Mangle Rules</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("firewall-mangle")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {mangleRules.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Layers className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No mangle rules configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Chain</th>
                    <th className="p-3 text-left font-medium">Action</th>
                    <th className="p-3 text-left font-medium">Protocol</th>
                    <th className="p-3 text-left font-medium">Src Address</th>
                    <th className="p-3 text-left font-medium">Dst Address</th>
                    <th className="p-3 text-left font-medium">Bytes</th>
                  </tr>
                </thead>
                <tbody>
                  {mangleRules.map((rule, idx) => (
                    <tr
                      key={`mangle-${rule._index}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        rule.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="text-sm text-foreground capitalize">{rule.chain || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getActionColor(rule.action)}`}>
                          {rule.action || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{rule.protocol || "any"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{rule.src_address || "any"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{rule.dst_address || "any"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{formatBytes(rule.bytes)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Connections Section */}
      {(activeTab === "all" || activeTab === "connections") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Active Connections</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("firewall-connections")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {connections.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Cable className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No active connections</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Protocol</th>
                    <th className="p-3 text-left font-medium">Source</th>
                    <th className="p-3 text-left font-medium"></th>
                    <th className="p-3 text-left font-medium">Destination</th>
                    <th className="p-3 text-left font-medium">State</th>
                    <th className="p-3 text-left font-medium">Timeout</th>
                  </tr>
                </thead>
                <tbody>
                  {connections.slice(0, activeTab === "all" ? 5 : 50).map((conn, idx) => (
                    <tr
                      key={`conn-${conn.src_address}-${conn.dst_address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getProtocolColor(conn.protocol)}`}>
                          {conn.protocol?.toUpperCase() || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{conn.src_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <ArrowRight className="h-4 w-4 text-muted-foreground" />
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{conn.dst_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${conn.tcp_state === "established" ? "text-foreground" : "text-muted-foreground"}`}>
                          {conn.tcp_state || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{conn.timeout || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && connections.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("connections")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{connections.length - 5} more connections
                  </button>
                </div>
              )}
              {activeTab === "connections" && connections.length > 50 && (
                <div className="p-3 border-t border-border text-center text-muted-foreground text-sm">
                  Showing first 50 of {connections.length} connections
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Address Lists Section */}
      {activeTab === "address-lists" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Address Lists</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("firewall-address-lists")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {addressLists.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <List className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No address lists configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">List</th>
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Type</th>
                    <th className="p-3 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {addressLists.map((item, idx) => (
                    <tr
                      key={`addr-${item.list}-${item.address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        item.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {item.list || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{item.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          item.dynamic === "true" ? "bg-secondary text-muted-foreground" : "bg-secondary text-foreground"
                        }`}>
                          {item.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground truncate max-w-48 block">
                          {item.comment || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
