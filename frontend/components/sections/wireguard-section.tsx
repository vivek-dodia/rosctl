"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Link, Unlink, Key, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WireGuardInterface {
  _index?: string
  name?: string
  mtu?: string
  listen_port?: string
  private_key?: string
  public_key?: string
  running?: string
  disabled?: string
}

interface WireGuardPeer {
  _index?: string
  interface?: string
  public_key?: string
  endpoint_address?: string
  endpoint_port?: string
  allowed_address?: string
  current_endpoint_address?: string
  current_endpoint_port?: string
  last_handshake?: string
  tx?: string
  rx?: string
  disabled?: string
}

interface WireGuardSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interfaces" | "peers"

function formatBytes(bytes: string | undefined): string {
  if (!bytes) return "-"
  const num = parseInt(bytes, 10)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
  return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
}

export function WireGuardSection({ deviceId }: WireGuardSectionProps) {
  const [interfaces, setInterfaces] = useState<WireGuardInterface[]>([])
  const [peers, setPeers] = useState<WireGuardPeer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interfaces")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interfaces") {
        const result = await api.executeCommand(deviceId, "/interface/wireguard/print")
        if (result.success && result.data) {
          setInterfaces(result.data as WireGuardInterface[])
        } else {
          setError(result.error || "Failed to fetch WireGuard interfaces")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/wireguard/peers/print")
        if (result.success && result.data) {
          setPeers(result.data as WireGuardPeer[])
        } else {
          setError(result.error || "Failed to fetch WireGuard peers")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch WireGuard data")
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

  const isRunning = (iface: WireGuardInterface) => iface.running === "true"
  const isDisabled = (entry: WireGuardInterface | WireGuardPeer) => entry.disabled === "true"
  const hasHandshake = (peer: WireGuardPeer) => !!peer.last_handshake && peer.last_handshake !== "never"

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
          WireGuard ({activeTab === "interfaces" ? interfaces.length : peers.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("interfaces")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "interfaces" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Shield className="h-4 w-4" />
          Interfaces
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
      </div>

      {activeTab === "interfaces" ? (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No WireGuard interfaces configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Listen Port</th>
                    <th className="p-4 text-left font-medium">Public Key</th>
                    <th className="p-4 text-left font-medium">MTU</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(iface) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{iface.listen_port || "-"}</code>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1">
                          <Key className="h-3 w-3 text-muted-foreground" />
                          <code className="text-xs text-muted-foreground truncate max-w-32">
                            {iface.public_key ? `${iface.public_key.slice(0, 16)}...` : "-"}
                          </code>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.mtu || "1420"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          isRunning(iface) ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                        }`}>
                          {isRunning(iface) ? "Running" : "Stopped"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        peers.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Link className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No WireGuard peers configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Endpoint</th>
                    <th className="p-4 text-left font-medium">Allowed Address</th>
                    <th className="p-4 text-left font-medium">Last Handshake</th>
                    <th className="p-4 text-left font-medium">Traffic</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {peers.map((peer, idx) => (
                    <tr
                      key={`${peer.public_key}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(peer) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{peer.interface || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">
                          {peer.current_endpoint_address || peer.endpoint_address || "-"}
                          {(peer.current_endpoint_port || peer.endpoint_port) &&
                            `:${peer.current_endpoint_port || peer.endpoint_port}`}
                        </code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{peer.allowed_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{peer.last_handshake || "never"}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <ArrowUpDown className="h-3 w-3" />
                          <span className="text-muted-foreground">↓{formatBytes(peer.rx)}</span>
                          <span className="text-muted-foreground">↑{formatBytes(peer.tx)}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          hasHandshake(peer) ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                        }`}>
                          {hasHandshake(peer) ? <Link className="h-3 w-3" /> : <Unlink className="h-3 w-3" />}
                          {hasHandshake(peer) ? "Connected" : "Waiting"}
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
