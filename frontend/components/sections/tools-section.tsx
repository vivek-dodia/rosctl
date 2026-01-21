"use client"

import { useEffect, useState } from "react"
import { Loader2, RefreshCw, Activity, Clock, Wifi } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"

interface NetwatchData {
  _index?: string
  host?: string
  interval?: string
  timeout?: string
  status?: string
  since?: string
  up_script?: string
  down_script?: string
  comment?: string
  disabled?: string
}

interface PingResult {
  host?: string
  sent?: string
  received?: string
  packet_loss?: string
  min_rtt?: string
  avg_rtt?: string
  max_rtt?: string
}

interface ToolsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "netwatch" | "ping"

export function ToolsSection({ deviceId }: ToolsSectionProps) {
  const [netwatch, setNetwatch] = useState<NetwatchData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("netwatch")

  const fetchNetwatch = async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/tool/netwatch/print")
      if (result.success && result.data) {
        setNetwatch(result.data as NetwatchData[])
      } else {
        setError(result.error || "Failed to fetch netwatch")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch netwatch")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (activeTab === "netwatch") {
      fetchNetwatch()
    }
  }, [deviceId, activeTab])

  const isDisabled = (item: NetwatchData) => item.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={fetchNetwatch}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Tools</h2>
        <Button variant="outline" size="sm" onClick={fetchNetwatch}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("netwatch")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "netwatch" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Netwatch ({netwatch.length})
        </button>
      </div>

      {activeTab === "netwatch" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Host</th>
                  <th className="p-4 text-left font-medium">Interval</th>
                  <th className="p-4 text-left font-medium">Timeout</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Since</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {netwatch.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      No netwatch entries configured
                    </td>
                  </tr>
                ) : (
                  netwatch.map((item, idx) => (
                    <tr
                      key={`${item.host}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(item) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{item._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Activity className="h-4 w-4 text-foreground" />
                          <code className="text-sm text-foreground">{item.host || "-"}</code>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{item.interval || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{item.timeout || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            item.status === "up"
                              ? "bg-secondary text-foreground"
                              : item.status === "down"
                              ? "bg-destructive/10 text-destructive"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          {item.status || "unknown"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{item.since || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground italic">{item.comment || "-"}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
