"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cpu, HardDrive, MemoryStick, Clock, Thermometer, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ResourceData {
  uptime?: string
  version?: string
  build_time?: string
  factory_software?: string
  free_memory?: string
  total_memory?: string
  cpu?: string
  cpu_count?: string
  cpu_frequency?: string
  cpu_load?: string
  free_hdd_space?: string
  total_hdd_space?: string
  architecture_name?: string
  board_name?: string
  platform?: string
  bad_blocks?: string
  write_sect_since_reboot?: string
  write_sect_total?: string
}

interface SystemResourcesSectionProps {
  deviceId: number
}

export function SystemResourcesSection({ deviceId }: SystemResourcesSectionProps) {
  const [resources, setResources] = useState<ResourceData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchResources = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/resource/print")
      if (result.success && result.data && Array.isArray(result.data) && result.data.length > 0) {
        setResources(result.data[0] as ResourceData)
      } else {
        setError(result.error || "Failed to fetch system resources")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch system resources")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchResources(false),
  })

  useEffect(() => {
    fetchResources(true)
  }, [fetchResources])

  const parseBytes = (bytesStr?: string): number => {
    if (!bytesStr) return 0
    const num = parseInt(bytesStr.replace(/[^0-9]/g, ""))
    return isNaN(num) ? 0 : num
  }

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 B"
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
  }

  const getMemoryPercent = (): number => {
    if (!resources?.total_memory || !resources?.free_memory) return 0
    const total = parseBytes(resources.total_memory)
    const free = parseBytes(resources.free_memory)
    if (total === 0) return 0
    return Math.round(((total - free) / total) * 100)
  }

  const getHddPercent = (): number => {
    if (!resources?.total_hdd_space || !resources?.free_hdd_space) return 0
    const total = parseBytes(resources.total_hdd_space)
    const free = parseBytes(resources.free_hdd_space)
    if (total === 0) return 0
    return Math.round(((total - free) / total) * 100)
  }

  const getCpuLoad = (): number => {
    if (!resources?.cpu_load) return 0
    const load = parseInt(resources.cpu_load.replace("%", ""))
    return isNaN(load) ? 0 : load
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
        <Button variant="outline" size="sm" onClick={fetchResources}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  if (!resources) {
    return (
      <div className="bg-card rounded-lg p-6 text-center text-muted-foreground">
        No resource data available
      </div>
    )
  }

  const memoryPercent = getMemoryPercent()
  const hddPercent = getHddPercent()
  const cpuLoad = getCpuLoad()

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Resources</h2>
        <Button variant="outline" size="sm" onClick={() => fetchResources(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-foreground/10">
              <Cpu className="h-5 w-5 text-foreground" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">CPU</h3>
              <p className="text-xs text-muted-foreground">{resources.cpu || "Unknown"}</p>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Load</span>
              <span className="text-foreground font-medium">{cpuLoad}%</span>
            </div>
            <div className="w-full bg-secondary rounded-full h-2">
              <div
                className={`h-2 rounded-full transition-all ${
                  cpuLoad > 80 ? "bg-[#EF4444]" : cpuLoad > 50 ? "bg-[#F59E0B]" : "bg-[#4ADE80]"
                }`}
                style={{ width: `${cpuLoad}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{resources.cpu_count || "1"} cores</span>
              <span>{resources.cpu_frequency || "-"}</span>
            </div>
          </div>
        </div>

        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-[#8B5CF6]/10">
              <MemoryStick className="h-5 w-5 text-[#8B5CF6]" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">Memory</h3>
              <p className="text-xs text-muted-foreground">RAM Usage</p>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Used</span>
              <span className="text-foreground font-medium">{memoryPercent}%</span>
            </div>
            <div className="w-full bg-secondary rounded-full h-2">
              <div
                className={`h-2 rounded-full transition-all ${
                  memoryPercent > 80 ? "bg-[#EF4444]" : memoryPercent > 50 ? "bg-[#F59E0B]" : "bg-[#8B5CF6]"
                }`}
                style={{ width: `${memoryPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Free: {formatBytes(parseBytes(resources.free_memory))}</span>
              <span>Total: {formatBytes(parseBytes(resources.total_memory))}</span>
            </div>
          </div>
        </div>

        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-[#F59E0B]/10">
              <HardDrive className="h-5 w-5 text-[#F59E0B]" />
            </div>
            <div>
              <h3 className="text-sm font-medium text-foreground">Storage</h3>
              <p className="text-xs text-muted-foreground">HDD/Flash</p>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Used</span>
              <span className="text-foreground font-medium">{hddPercent}%</span>
            </div>
            <div className="w-full bg-secondary rounded-full h-2">
              <div
                className={`h-2 rounded-full transition-all ${
                  hddPercent > 80 ? "bg-[#EF4444]" : hddPercent > 50 ? "bg-[#F59E0B]" : "bg-[#F59E0B]"
                }`}
                style={{ width: `${hddPercent}%` }}
              />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Free: {formatBytes(parseBytes(resources.free_hdd_space))}</span>
              <span>Total: {formatBytes(parseBytes(resources.total_hdd_space))}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-card rounded-lg p-6">
        <h3 className="text-sm font-medium text-foreground mb-4">System Information</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="flex items-center gap-3">
            <Clock className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Uptime</p>
              <p className="text-sm text-foreground">{resources.uptime || "-"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Zap className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Version</p>
              <p className="text-sm text-foreground">{resources.version || "-"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <HardDrive className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Board</p>
              <p className="text-sm text-foreground">{resources.board_name || "-"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Cpu className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Architecture</p>
              <p className="text-sm text-foreground">{resources.architecture_name || "-"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <HardDrive className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Platform</p>
              <p className="text-sm text-foreground">{resources.platform || "-"}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Clock className="h-4 w-4 text-muted-foreground" />
            <div>
              <p className="text-xs text-muted-foreground">Build Time</p>
              <p className="text-sm text-foreground">{resources.build_time || "-"}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
