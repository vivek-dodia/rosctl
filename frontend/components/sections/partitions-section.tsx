"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Layers, CheckCircle, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface Partition {
  _index?: string
  name?: string
  size?: string
  version?: string
  active?: string
  running?: string
  fallback?: string
}

interface PartitionsSectionProps {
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

export function PartitionsSection({ deviceId }: PartitionsSectionProps) {
  const [partitions, setPartitions] = useState<Partition[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/partitions/print")
      if (result.success && result.data) {
        setPartitions(result.data as Partition[])
      } else {
        setPartitions([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch partitions")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Partitions ({partitions.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {partitions.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No partitions found</p>
          <p className="text-sm mt-2">Dual-boot partitions will appear here</p>
        </div>
      ) : (
        <div className="space-y-3">
          {partitions.map((partition, idx) => {
            const isRunning = partition.running === "true"
            const isActive = partition.active === "true"
            const isFallback = partition.fallback === "true"

            return (
              <div
                key={`${partition.name}-${idx}`}
                className={`bg-card rounded-lg p-4 ${isRunning ? "ring-1 ring-border" : ""}`}
              >
                <div className="flex items-center gap-3 mb-3">
                  <Layers className={`h-5 w-5 ${isRunning ? "text-foreground" : "text-muted-foreground"}`} />
                  <div>
                    <div className="font-medium text-foreground flex items-center gap-2">
                      {partition.name || "Unknown"}
                      {isRunning && (
                        <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">Running</span>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {partition.version || "Unknown version"}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Size</div>
                    <div className="text-foreground font-medium">{formatBytes(partition.size)}</div>
                  </div>
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Active</div>
                    <div className="flex items-center gap-1">
                      {isActive ? (
                        <>
                          <CheckCircle className="h-3 w-3 text-foreground" />
                          <span className="text-foreground">Yes</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">No</span>
                      )}
                    </div>
                  </div>
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Fallback</div>
                    <div className="flex items-center gap-1">
                      {isFallback ? (
                        <>
                          <Clock className="h-3 w-3 text-muted-foreground" />
                          <span className="text-muted-foreground">Yes</span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">No</span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
