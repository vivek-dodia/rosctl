"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, Globe, Lock, Unlock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WalledGardenEntry {
  _index?: string
  server?: string
  dst_host?: string
  dst_port?: string
  src_address?: string
  path?: string
  method?: string
  action?: string
  disabled?: string
  comment?: string
}

interface WalledGardenIpEntry {
  _index?: string
  server?: string
  dst_address?: string
  src_address?: string
  action?: string
  disabled?: string
  comment?: string
}

interface HotspotWalledGardenSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "http" | "ip"

export function HotspotWalledGardenSection({ deviceId }: HotspotWalledGardenSectionProps) {
  const [httpEntries, setHttpEntries] = useState<WalledGardenEntry[]>([])
  const [ipEntries, setIpEntries] = useState<WalledGardenIpEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("http")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "http") {
        const result = await api.executeCommand(deviceId, "/ip/hotspot/walled-garden/print")
        if (result.success && result.data) {
          setHttpEntries(result.data as WalledGardenEntry[])
        } else {
          setHttpEntries([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/hotspot/walled-garden/ip/print")
        if (result.success && result.data) {
          setIpEntries(result.data as WalledGardenIpEntry[])
        } else {
          setIpEntries([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch walled garden")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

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
          Walled Garden ({activeTab === "http" ? httpEntries.length : ipEntries.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("http")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "http" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Globe className="h-4 w-4" />
          HTTP
        </button>
        <button
          onClick={() => setActiveTab("ip")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "ip" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Shield className="h-4 w-4" />
          IP
        </button>
      </div>

      {activeTab === "http" ? (
        httpEntries.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Globe className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No HTTP walled garden entries</p>
            <p className="text-sm mt-2">Allow unauthenticated access to specific URLs</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Dst Host</th>
                    <th className="p-4 text-left font-medium">Path</th>
                    <th className="p-4 text-left font-medium">Action</th>
                    <th className="p-4 text-left font-medium">Server</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {httpEntries.map((entry, idx) => (
                    <tr
                      key={`${entry.dst_host}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        entry.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{entry.dst_host || "*"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{entry.path || "*"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium flex items-center gap-1 w-fit ${
                          entry.action === "allow" || entry.action === "accept"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {entry.action === "allow" || entry.action === "accept" ? (
                            <Unlock className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                          {entry.action || "allow"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.server || "all"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          entry.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {entry.disabled === "true" ? "Disabled" : "Enabled"}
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
        ipEntries.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No IP walled garden entries</p>
            <p className="text-sm mt-2">Allow unauthenticated access to specific IPs</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Dst Address</th>
                    <th className="p-4 text-left font-medium">Src Address</th>
                    <th className="p-4 text-left font-medium">Action</th>
                    <th className="p-4 text-left font-medium">Server</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ipEntries.map((entry, idx) => (
                    <tr
                      key={`${entry.dst_address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        entry.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{entry.dst_address || "*"}</code>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{entry.src_address || "*"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          entry.action === "accept"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {entry.action || "accept"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.server || "all"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          entry.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {entry.disabled === "true" ? "Disabled" : "Enabled"}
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
