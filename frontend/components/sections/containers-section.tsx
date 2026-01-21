"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Box, Play, Square, Pause, HardDrive } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ContainerData {
  _index?: string
  name?: string
  tag?: string
  os?: string
  arch?: string
  interface?: string
  root_dir?: string
  mounts?: string
  envlist?: string
  status?: string
  comment?: string
}

interface ContainersSectionProps {
  deviceId: number
  refreshKey?: number
}

export function ContainersSection({ deviceId }: ContainersSectionProps) {
  const [containers, setContainers] = useState<ContainerData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchContainers = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/container/print")
      if (result.success && result.data) {
        setContainers(result.data as ContainerData[])
      } else {
        setError(result.error || "Failed to fetch containers")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch containers")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchContainers(false),
  })

  useEffect(() => {
    fetchContainers(true)
  }, [fetchContainers])

  const getStatusIcon = (status: string = "") => {
    switch (status.toLowerCase()) {
      case "running":
        return <Play className="h-4 w-4 text-foreground" />
      case "stopped":
        return <Square className="h-4 w-4 text-muted-foreground" />
      case "paused":
        return <Pause className="h-4 w-4 text-muted-foreground" />
      default:
        return <Box className="h-4 w-4 text-muted-foreground" />
    }
  }

  const getStatusColor = (status: string = "") => {
    switch (status.toLowerCase()) {
      case "running":
        return "bg-secondary text-foreground"
      case "stopped":
        return "bg-secondary text-muted-foreground"
      case "paused":
        return "bg-secondary text-muted-foreground"
      case "extracting":
      case "downloading":
        return "bg-secondary text-muted-foreground"
      default:
        return "bg-secondary text-muted-foreground"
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
        <Button variant="outline" size="sm" onClick={() => fetchContainers(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Containers ({containers.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchContainers(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {containers.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Box className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No containers found</p>
          <p className="text-sm mt-2">Container support requires the container package and device-mode enabled</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {containers.map((container, idx) => (
            <div
              key={`${container.name}-${idx}`}
              className="bg-card rounded-lg border border-border overflow-hidden"
            >
              <div className="p-4 border-b border-border">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    {getStatusIcon(container.status)}
                    <div>
                      <h3 className="font-medium text-foreground">
                        {container.name || container.tag || "Unnamed"}
                      </h3>
                      <p className="text-xs text-muted-foreground">{container.tag || "-"}</p>
                    </div>
                  </div>
                  <span className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${getStatusColor(container.status)}`}>
                    {container.status || "unknown"}
                  </span>
                </div>
              </div>
              <div className="p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Interface</span>
                  <span className="text-foreground">{container.interface || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">OS / Arch</span>
                  <span className="text-foreground">{container.os || "-"} / {container.arch || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Root Dir</span>
                  <div className="flex items-center gap-1 text-foreground">
                    <HardDrive className="h-3 w-3" />
                    <span className="truncate max-w-32">{container.root_dir || "-"}</span>
                  </div>
                </div>
                {container.envlist && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Env List</span>
                    <span className="text-foreground">{container.envlist}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
