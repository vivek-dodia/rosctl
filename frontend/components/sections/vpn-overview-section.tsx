"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Lock, Key, Link, Users, ArrowRight, Radio } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WireGuardInterface {
  _index?: string
  name?: string
  listen_port?: string
  running?: string
  disabled?: string
}

interface WireGuardPeer {
  _index?: string
  interface?: string
  endpoint_address?: string
  last_handshake?: string
  tx?: string
  rx?: string
  disabled?: string
}

interface IpsecActivePeer {
  _index?: string
  state?: string
  side?: string
  uptime?: string
  local_address?: string
  remote_address?: string
}

interface PPPActive {
  _index?: string
  name?: string
  service?: string
  address?: string
  uptime?: string
}

interface L2tpServer {
  _index?: string
  name?: string
  enabled?: string
  disabled?: string
}

interface VpnOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "wireguard" | "ipsec" | "ppp" | "l2tp"

export function VpnOverviewSection({ deviceId, onNavigate }: VpnOverviewSectionProps) {
  const [wgInterfaces, setWgInterfaces] = useState<WireGuardInterface[]>([])
  const [wgPeers, setWgPeers] = useState<WireGuardPeer[]>([])
  const [ipsecActive, setIpsecActive] = useState<IpsecActivePeer[]>([])
  const [pppActive, setPppActive] = useState<PPPActive[]>([])
  const [l2tpServers, setL2tpServers] = useState<L2tpServer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [wgIfaceResult, wgPeerResult, ipsecResult, pppResult, l2tpResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/wireguard/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/wireguard/peers/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/ipsec/active-peers/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ppp/active/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/l2tp-server/server/print").catch(() => ({ success: false, data: [] })),
      ])

      setWgInterfaces(wgIfaceResult.success && wgIfaceResult.data ? wgIfaceResult.data as WireGuardInterface[] : [])
      setWgPeers(wgPeerResult.success && wgPeerResult.data ? wgPeerResult.data as WireGuardPeer[] : [])
      setIpsecActive(ipsecResult.success && ipsecResult.data ? ipsecResult.data as IpsecActivePeer[] : [])
      setPppActive(pppResult.success && pppResult.data ? pppResult.data as PPPActive[] : [])
      setL2tpServers(l2tpResult.success && l2tpResult.data ? l2tpResult.data as L2tpServer[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch VPN data")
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
  const wgRunning = wgInterfaces.filter(i => i.running === "true").length
  const wgPeersActive = wgPeers.filter(p => p.last_handshake && p.last_handshake !== "never" && p.disabled !== "true").length
  const ipsecEstablished = ipsecActive.filter(p => p.state === "established").length
  const pppSessions = pppActive.length
  const l2tpEnabled = l2tpServers.filter(s => s.disabled !== "true").length

  const formatBytes = (bytes?: string) => {
    if (!bytes) return "-"
    const num = parseInt(bytes, 10)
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
    { id: "all", label: "All", icon: Lock },
    { id: "wireguard", label: "WireGuard", icon: Shield },
    { id: "ipsec", label: "IPsec", icon: Key },
    { id: "ppp", label: "PPP/L2TP", icon: Users },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">VPN Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setActiveTab("wireguard")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "wireguard" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${wgInterfaces.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">WireGuard</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{wgPeersActive}/{wgPeers.length}</div>
          <div className="text-xs text-muted-foreground mt-1">{wgRunning} interfaces up</div>
        </button>

        <button
          onClick={() => setActiveTab("ipsec")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ipsec" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${ipsecActive.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">IPsec</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{ipsecEstablished}</div>
          <div className="text-xs text-muted-foreground mt-1">active tunnels</div>
        </button>

        <button
          onClick={() => setActiveTab("ppp")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ppp" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${pppActive.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">PPP Sessions</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{pppSessions}</div>
          <div className="text-xs text-muted-foreground mt-1">active connections</div>
        </button>

        <button
          onClick={() => onNavigate?.("vpn-l2tp")}
          className="bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50"
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${l2tpServers.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">L2TP Server</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{l2tpEnabled > 0 ? "On" : "Off"}</div>
          <div className="text-xs text-muted-foreground mt-1">{l2tpServers.length} configured</div>
        </button>
      </div>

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

      {/* WireGuard Section */}
      {(activeTab === "all" || activeTab === "wireguard") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">WireGuard Peers</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("vpn-wireguard")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {wgPeers.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Shield className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No WireGuard peers configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Endpoint</th>
                    <th className="p-3 text-left font-medium">Last Handshake</th>
                    <th className="p-3 text-left font-medium">TX/RX</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {wgPeers.slice(0, activeTab === "all" ? 5 : undefined).map((peer, idx) => {
                    const hasHandshake = peer.last_handshake && peer.last_handshake !== "never"
                    return (
                      <tr
                        key={`wg-${peer.interface}-${idx}`}
                        className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                          peer.disabled === "true" ? "opacity-50" : ""
                        }`}
                      >
                        <td className="p-3">
                          <span className="text-sm font-medium text-foreground">{peer.interface || "-"}</span>
                        </td>
                        <td className="p-3">
                          <code className="text-sm text-muted-foreground">{peer.endpoint_address || "-"}</code>
                        </td>
                        <td className="p-3">
                          <span className="text-sm text-muted-foreground">{peer.last_handshake || "never"}</span>
                        </td>
                        <td className="p-3">
                          <span className="text-sm text-muted-foreground">
                            ↑{formatBytes(peer.tx)} / ↓{formatBytes(peer.rx)}
                          </span>
                        </td>
                        <td className="p-3">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            hasHandshake
                              ? "bg-secondary text-foreground"
                              : "bg-secondary text-muted-foreground"
                          }`}>
                            {hasHandshake ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {activeTab === "all" && wgPeers.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("wireguard")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{wgPeers.length - 5} more peers
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* IPsec Section */}
      {(activeTab === "all" || activeTab === "ipsec") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">IPsec Active Peers</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("vpn-ipsec")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {ipsecActive.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Key className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No active IPsec tunnels</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Local</th>
                    <th className="p-3 text-left font-medium">Remote</th>
                    <th className="p-3 text-left font-medium">State</th>
                    <th className="p-3 text-left font-medium">Side</th>
                    <th className="p-3 text-left font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {ipsecActive.slice(0, activeTab === "all" ? 5 : undefined).map((peer, idx) => (
                    <tr
                      key={`ipsec-${peer.local_address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <code className="text-sm text-foreground">{peer.local_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{peer.remote_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          peer.state === "established"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {peer.state || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground capitalize">{peer.side || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{peer.uptime || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && ipsecActive.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("ipsec")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{ipsecActive.length - 5} more tunnels
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* PPP Active Sessions Section */}
      {(activeTab === "all" || activeTab === "ppp") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">PPP Active Sessions</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("vpn-ppp")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {pppActive.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No active PPP sessions</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Service</th>
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Uptime</th>
                  </tr>
                </thead>
                <tbody>
                  {pppActive.slice(0, activeTab === "all" ? 5 : undefined).map((session, idx) => (
                    <tr
                      key={`ppp-${session.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{session.name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {session.service || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{session.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{session.uptime || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && pppActive.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("ppp")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{pppActive.length - 5} more sessions
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
