"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, HardDrive, Database } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface Disk {
  _index?: string
  name?: string
  type?: string
  label?: string
  size?: string
  free?: string
  fs?: string
  slot?: string
  model?: string
  serial?: string
  interface?: string
  smart?: string
  disk_logs?: string
  eject?: string
}

interface DiskSectionProps {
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

export function DiskSection({ deviceId }: DiskSectionProps) {
  const [disks, setDisks] = useState<Disk[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/disk/print")
      if (result.success && result.data) {
        setDisks(result.data as Disk[])
      } else {
        setDisks([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch disk info")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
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
          Disks ({disks.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {disks.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <HardDrive className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No disks found</p>
          <p className="text-sm mt-2">Storage devices will appear here</p>
        </div>
      ) : (
        <div className="space-y-3">
          {disks.map((disk, idx) => {
            const sizeNum = parseInt(disk.size || "0") || 0
            const freeNum = parseInt(disk.free || "0") || 0
            const usedPercent = sizeNum > 0 ? Math.round(((sizeNum - freeNum) / sizeNum) * 100) : 0

            return (
              <div key={`${disk.name}-${idx}`} className="bg-card rounded-lg p-4">
                <div className="flex items-center gap-3 mb-3">
                  <HardDrive className="h-5 w-5 text-foreground" />
                  <div>
                    <div className="font-medium text-foreground">{disk.name || disk.label || "Unknown"}</div>
                    <div className="text-sm text-muted-foreground">
                      {disk.type || "disk"} • {disk.fs || "unknown fs"}
                    </div>
                  </div>
                  {disk.model && (
                    <span className="ml-auto text-sm text-muted-foreground">{disk.model}</span>
                  )}
                </div>

                {/* Usage Bar */}
                <div className="mb-3">
                  <div className="flex justify-between text-sm mb-1">
                    <span className="text-muted-foreground">Used</span>
                    <span className="text-foreground">{usedPercent}%</span>
                  </div>
                  <div className="h-2 bg-secondary rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        usedPercent > 90 ? "bg-red-500" : usedPercent > 70 ? "bg-yellow-500" : "bg-green-500"
                      }`}
                      style={{ width: `${usedPercent}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 text-sm">
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Total Size</div>
                    <div className="text-foreground font-medium">{formatBytes(disk.size)}</div>
                  </div>
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Free Space</div>
                    <div className="text-foreground font-medium">{formatBytes(disk.free)}</div>
                  </div>
                  <div className="p-2 bg-secondary rounded">
                    <div className="text-muted-foreground text-xs">Slot</div>
                    <div className="text-foreground font-medium">{disk.slot || "-"}</div>
                  </div>
                </div>

                {(disk.serial || disk.interface) && (
                  <div className="flex gap-2 mt-3 text-xs">
                    {disk.serial && (
                      <span className="px-2 py-0.5 rounded bg-secondary text-muted-foreground">
                        S/N: {disk.serial}
                      </span>
                    )}
                    {disk.interface && (
                      <span className="px-2 py-0.5 rounded bg-secondary text-muted-foreground">
                        {disk.interface}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
