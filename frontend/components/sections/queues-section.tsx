"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Gauge } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SimpleQueueData {
  _index?: string
  name?: string
  target?: string
  max_limit?: string
  burst_limit?: string
  burst_threshold?: string
  burst_time?: string
  packet_marks?: string
  priority?: string
  queue?: string
  bytes?: string
  packets?: string
  disabled?: string
  invalid?: string
  dynamic?: string
  comment?: string
}

interface TreeQueueData {
  _index?: string
  name?: string
  parent?: string
  packet_mark?: string
  limit_at?: string
  max_limit?: string
  burst_limit?: string
  burst_threshold?: string
  burst_time?: string
  priority?: string
  queue?: string
  bytes?: string
  packets?: string
  disabled?: string
  invalid?: string
  comment?: string
}

interface QueuesSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "simple" | "tree"

export function QueuesSection({ deviceId }: QueuesSectionProps) {
  const [simpleQueues, setSimpleQueues] = useState<SimpleQueueData[]>([])
  const [treeQueues, setTreeQueues] = useState<TreeQueueData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("simple")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "simple") {
        const result = await api.executeCommand(deviceId, "/queue/simple/print")
        if (result.success && result.data) {
          setSimpleQueues(result.data as SimpleQueueData[])
        } else {
          setError(result.error || "Failed to fetch simple queues")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/queue/tree/print")
        if (result.success && result.data) {
          setTreeQueues(result.data as TreeQueueData[])
        } else {
          setError(result.error || "Failed to fetch tree queues")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch queues")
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

  const formatBytes = (bytes?: string) => {
    if (!bytes) return "0 B"
    const num = parseInt(bytes)
    if (isNaN(num)) return bytes
    if (num < 1024) return `${num} B`
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
    if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
    return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
  }

  const isDisabled = (item: SimpleQueueData | TreeQueueData) => item.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchData()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Queues</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("simple")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "simple" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Simple ({simpleQueues.length})
        </button>
        <button
          onClick={() => setActiveTab("tree")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "tree" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Tree ({treeQueues.length})
        </button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === "simple" ? (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Target</th>
                  <th className="p-4 text-left font-medium">Max Limit</th>
                  <th className="p-4 text-left font-medium">Burst</th>
                  <th className="p-4 text-left font-medium">Bytes</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {simpleQueues.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      No simple queues configured
                    </td>
                  </tr>
                ) : (
                  simpleQueues.map((queue, idx) => (
                    <tr
                      key={`${queue.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(queue) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{queue._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Gauge className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{queue.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{queue.target || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{queue.max_limit || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{queue.burst_limit || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{formatBytes(queue.bytes)}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            isDisabled(queue)
                              ? "bg-secondary text-muted-foreground"
                              : "bg-secondary text-foreground"
                          }`}
                        >
                          {isDisabled(queue) ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Parent</th>
                  <th className="p-4 text-left font-medium">Packet Mark</th>
                  <th className="p-4 text-left font-medium">Max Limit</th>
                  <th className="p-4 text-left font-medium">Bytes</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {treeQueues.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      No tree queues configured
                    </td>
                  </tr>
                ) : (
                  treeQueues.map((queue, idx) => (
                    <tr
                      key={`${queue.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(queue) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{queue._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Gauge className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{queue.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{queue.parent || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{queue.packet_mark || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{queue.max_limit || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{formatBytes(queue.bytes)}</span>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            isDisabled(queue)
                              ? "bg-secondary text-muted-foreground"
                              : "bg-secondary text-foreground"
                          }`}
                        >
                          {isDisabled(queue) ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
