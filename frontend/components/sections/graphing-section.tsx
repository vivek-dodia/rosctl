"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, BarChart3, Network, HardDrive, Cpu } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface GraphingInterface {
  _index?: string
  interface?: string
  allow_address?: string
  store_on_disk?: string
  disabled?: string
}

interface GraphingResource {
  _index?: string
  allow_address?: string
  store_on_disk?: string
  disabled?: string
}

interface GraphingQueue {
  _index?: string
  simple_queue?: string
  allow_address?: string
  store_on_disk?: string
  disabled?: string
}

interface GraphingSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interface" | "resource" | "queue"

export function GraphingSection({ deviceId }: GraphingSectionProps) {
  const [interfaces, setInterfaces] = useState<GraphingInterface[]>([])
  const [resources, setResources] = useState<GraphingResource[]>([])
  const [queues, setQueues] = useState<GraphingQueue[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interface")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interface") {
        const result = await api.executeCommand(deviceId, "/tool/graphing/interface/print")
        if (result.success && result.data) {
          setInterfaces(result.data as GraphingInterface[])
        } else {
          setInterfaces([])
        }
      } else if (tab === "resource") {
        const result = await api.executeCommand(deviceId, "/tool/graphing/resource/print")
        if (result.success && result.data) {
          setResources(result.data as GraphingResource[])
        } else {
          setResources([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/tool/graphing/queue/print")
        if (result.success && result.data) {
          setQueues(result.data as GraphingQueue[])
        } else {
          setQueues([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch graphing data")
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
          Graphing
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("interface")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "interface" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Interfaces ({interfaces.length})
        </button>
        <button
          onClick={() => setActiveTab("resource")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "resource" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Cpu className="h-4 w-4" />
          Resources ({resources.length})
        </button>
        <button
          onClick={() => setActiveTab("queue")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "queue" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Queues ({queues.length})
        </button>
      </div>

      {activeTab === "interface" ? (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No interface graphing configured</p>
            <p className="text-sm mt-2">Add interfaces to collect traffic statistics</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Allow Address</th>
                    <th className="p-4 text-left font-medium">Store on Disk</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.interface || "all"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{iface.allow_address || "0.0.0.0/0"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          iface.store_on_disk === "true" || iface.store_on_disk === "yes"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {iface.store_on_disk === "true" || iface.store_on_disk === "yes" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : activeTab === "resource" ? (
        resources.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Cpu className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No resource graphing configured</p>
            <p className="text-sm mt-2">Add resource graphing to monitor CPU and memory</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Allow Address</th>
                    <th className="p-4 text-left font-medium">Store on Disk</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {resources.map((res, idx) => (
                    <tr
                      key={idx}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        res.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{res._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{res.allow_address || "0.0.0.0/0"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          res.store_on_disk === "true" || res.store_on_disk === "yes"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {res.store_on_disk === "true" || res.store_on_disk === "yes" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          res.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {res.disabled === "true" ? "Disabled" : "Enabled"}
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
        queues.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No queue graphing configured</p>
            <p className="text-sm mt-2">Add queue graphing to monitor bandwidth usage</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Queue</th>
                    <th className="p-4 text-left font-medium">Allow Address</th>
                    <th className="p-4 text-left font-medium">Store on Disk</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {queues.map((queue, idx) => (
                    <tr
                      key={`${queue.simple_queue}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        queue.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{queue._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{queue.simple_queue || "all"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{queue.allow_address || "0.0.0.0/0"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs ${
                          queue.store_on_disk === "true" || queue.store_on_disk === "yes"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {queue.store_on_disk === "true" || queue.store_on_disk === "yes" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          queue.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {queue.disabled === "true" ? "Disabled" : "Enabled"}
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
