"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, ShieldCheck, Lock, Key, Link, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface IpsecPeer {
  _index?: string
  name?: string
  address?: string
  profile?: string
  exchange_mode?: string
  passive?: string
  send_initial_contact?: string
  disabled?: string
  comment?: string
}

interface IpsecPolicy {
  _index?: string
  peer?: string
  tunnel?: string
  src_address?: string
  dst_address?: string
  protocol?: string
  action?: string
  level?: string
  ipsec_protocols?: string
  proposal?: string
  disabled?: string
}

interface IpsecActivePeer {
  _index?: string
  id?: string
  state?: string
  phase2_count?: string
  initiator?: string
  responder?: string
  nat_traversal?: string
  side?: string
  uptime?: string
  last_seen?: string
  local_address?: string
  remote_address?: string
}

interface IpsecSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "active" | "peers" | "policies"

export function IpsecSection({ deviceId }: IpsecSectionProps) {
  const [peers, setPeers] = useState<IpsecPeer[]>([])
  const [policies, setPolicies] = useState<IpsecPolicy[]>([])
  const [activePeers, setActivePeers] = useState<IpsecActivePeer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("active")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "active") {
        const result = await api.executeCommand(deviceId, "/ip/ipsec/active-peers/print")
        if (result.success && result.data) {
          setActivePeers(result.data as IpsecActivePeer[])
        } else {
          setError(result.error || "Failed to fetch active peers")
        }
      } else if (tab === "peers") {
        const result = await api.executeCommand(deviceId, "/ip/ipsec/peer/print")
        if (result.success && result.data) {
          setPeers(result.data as IpsecPeer[])
        } else {
          setError(result.error || "Failed to fetch IPsec peers")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/ipsec/policy/print")
        if (result.success && result.data) {
          setPolicies(result.data as IpsecPolicy[])
        } else {
          setError(result.error || "Failed to fetch IPsec policies")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IPsec data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const getCurrentCount = () => {
    switch (activeTab) {
      case "active": return activePeers.length
      case "peers": return peers.length
      case "policies": return policies.length
    }
  }

  const isDisabled = (entry: IpsecPeer | IpsecPolicy) => entry.disabled === "true"

  const getStateColor = (state: string | undefined) => {
    switch (state) {
      case "established": return "bg-secondary text-foreground"
      case "connecting": return "bg-secondary text-muted-foreground"
      case "dying": return "bg-secondary text-muted-foreground"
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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          IPsec ({getCurrentCount()})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("active")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "active" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Activity className="h-4 w-4" />
          Active Peers
        </button>
        <button
          onClick={() => setActiveTab("peers")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "peers" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Link className="h-4 w-4" />
          Peers
        </button>
        <button
          onClick={() => setActiveTab("policies")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "policies" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Key className="h-4 w-4" />
          Policies
        </button>
      </div>

      {activeTab === "active" && (
        activePeers.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <ShieldCheck className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No active IPsec peers</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">State</th>
                    <th className="p-4 text-left font-medium">Local</th>
                    <th className="p-4 text-left font-medium">Remote</th>
                    <th className="p-4 text-left font-medium">Side</th>
                    <th className="p-4 text-left font-medium">SA Count</th>
                    <th className="p-4 text-left font-medium">Uptime</th>
                    <th className="p-4 text-left font-medium">NAT-T</th>
                  </tr>
                </thead>
                <tbody>
                  {activePeers.map((peer, idx) => (
                    <tr
                      key={`${peer.id}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${getStateColor(peer.state)}`}>
                          {peer.state || "unknown"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{peer.local_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{peer.remote_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer.side || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{peer.phase2_count || "0"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer.uptime || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          peer.nat_traversal === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {peer.nat_traversal === "true" ? "Yes" : "No"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "peers" && (
        peers.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Link className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No IPsec peers configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">Profile</th>
                    <th className="p-4 text-left font-medium">Exchange Mode</th>
                    <th className="p-4 text-left font-medium">Passive</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map((peer, idx) => (
                    <tr
                      key={`${peer.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(peer) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{peer.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{peer.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer.profile || "default"}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {peer.exchange_mode || "main"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">
                          {peer.passive === "true" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(peer)
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {isDisabled(peer) ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {activeTab === "policies" && (
        policies.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Key className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No IPsec policies configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Peer</th>
                    <th className="p-4 text-left font-medium">Src Address</th>
                    <th className="p-4 text-left font-medium">Dst Address</th>
                    <th className="p-4 text-left font-medium">Protocol</th>
                    <th className="p-4 text-left font-medium">Action</th>
                    <th className="p-4 text-left font-medium">Tunnel</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {policies.map((policy, idx) => (
                    <tr
                      key={`${policy.peer}-${policy.src_address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(policy) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{policy._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{policy.peer || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{policy.src_address || "any"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{policy.dst_address || "any"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{policy.protocol || "all"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          policy.action === "encrypt" ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                        }`}>
                          {policy.action || "encrypt"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">
                          {policy.tunnel === "true" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(policy)
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {isDisabled(policy) ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
