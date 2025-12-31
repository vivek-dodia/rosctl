"use client"

import { useEffect, useState, useCallback } from "react"
import {
  Loader2, RefreshCw, Server, Cpu, HardDrive, MemoryStick,
  Clock, Zap, Shield, Thermometer, Activity, Info, Hash, ArrowUpCircle
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { api, FirmwareCheckResponse } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ResourceData {
  uptime?: string
  version?: string
  build_time?: string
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
}

interface IdentityData {
  name?: string
}

interface RouterboardData {
  model?: string
  serial_number?: string
  firmware_type?: string
  current_firmware?: string
  upgrade_firmware?: string
}

interface LicenseData {
  software_id?: string
  level?: string
  nlevel?: string
  features?: string
}

interface HealthData {
  temperature?: string
  voltage?: string
  cpu_temperature?: string
  board_temperature?: string
  fan_speed?: string
  power_consumption?: string
}

interface ClockData {
  date?: string
  time?: string
  "time-zone-name"?: string
}

interface SystemOverviewSectionProps {
  deviceId: number
}

export function SystemOverviewSection({ deviceId }: SystemOverviewSectionProps) {
  const [resources, setResources] = useState<ResourceData | null>(null)
  const [identity, setIdentity] = useState<IdentityData | null>(null)
  const [routerboard, setRouterboard] = useState<RouterboardData | null>(null)
  const [license, setLicense] = useState<LicenseData | null>(null)
  const [health, setHealth] = useState<HealthData[] | null>(null)
  const [clock, setClock] = useState<ClockData | null>(null)
  const [firmwareUpdate, setFirmwareUpdate] = useState<FirmwareCheckResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [resourcesRes, identityRes, routerboardRes, licenseRes, healthRes, clockRes] = await Promise.all([
        api.executeCommand(deviceId, "/system/resource/print"),
        api.executeCommand(deviceId, "/system/identity/print"),
        api.executeCommand(deviceId, "/system/routerboard/print"),
        api.executeCommand(deviceId, "/system/license/print"),
        api.executeCommand(deviceId, "/system/health/print"),
        api.executeCommand(deviceId, "/system/clock/print"),
      ])

      if (resourcesRes.success && resourcesRes.data) {
        const data = Array.isArray(resourcesRes.data) ? resourcesRes.data[0] : resourcesRes.data
        setResources(data as ResourceData)
      }
      if (identityRes.success && identityRes.data) {
        const data = Array.isArray(identityRes.data) ? identityRes.data[0] : identityRes.data
        setIdentity(data as IdentityData)
      }
      if (routerboardRes.success && routerboardRes.data) {
        const data = Array.isArray(routerboardRes.data) ? routerboardRes.data[0] : routerboardRes.data
        setRouterboard(data as RouterboardData)
      }
      if (licenseRes.success && licenseRes.data) {
        const data = Array.isArray(licenseRes.data) ? licenseRes.data[0] : licenseRes.data
        setLicense(data as LicenseData)
      }
      if (healthRes.success && healthRes.data) {
        setHealth(healthRes.data as HealthData[])
      }
      if (clockRes.success && clockRes.data) {
        const data = Array.isArray(clockRes.data) ? clockRes.data[0] : clockRes.data
        setClock(data as ClockData)
      }

      // Check for firmware updates if we have a version
      if (resourcesRes.success && resourcesRes.data) {
        const resData = Array.isArray(resourcesRes.data) ? resourcesRes.data[0] : resourcesRes.data
        if (resData.version) {
          try {
            const firmwareCheck = await api.checkFirmwareUpdate(resData.version)
            setFirmwareUpdate(firmwareCheck)
          } catch {
            // Silently fail firmware check - not critical
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch system data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

  const parseBytes = (bytesStr?: string): number => {
    if (!bytesStr) return 0
    const num = parseInt(bytesStr.replace(/[^0-9]/g, ""))
    return isNaN(num) ? 0 : num
  }

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return "0 B"
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(0)} MB`
    return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`
  }

  const getPercent = (free?: string, total?: string): number => {
    const freeNum = parseBytes(free)
    const totalNum = parseBytes(total)
    if (totalNum === 0) return 0
    return Math.round(((totalNum - freeNum) / totalNum) * 100)
  }

  const getCpuLoad = (): number => {
    if (!resources?.cpu_load) return 0
    const load = parseInt(resources.cpu_load.replace("%", ""))
    return isNaN(load) ? 0 : load
  }

  // Get health value by name from array format
  const getHealthValue = (name: string): string | undefined => {
    if (!health || !Array.isArray(health)) return undefined
    const item = health.find((h: { name?: string; value?: string }) => h.name === name)
    return item?.value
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
      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const memoryPercent = getPercent(resources?.free_memory, resources?.total_memory)
  const storagePercent = getPercent(resources?.free_hdd_space, resources?.total_hdd_space)
  const cpuLoad = getCpuLoad()
  const needsUpgrade = routerboard?.upgrade_firmware &&
    routerboard.upgrade_firmware !== routerboard.current_firmware

  const cpuTemp = getHealthValue("cpu-temperature") || getHealthValue("temperature")
  const boardTemp = getHealthValue("board-temperature")
  const voltage = getHealthValue("voltage")

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Identity Card */}
      <div className="bg-card rounded-xl p-6">
        <div className="flex items-start gap-4">
          <div className="p-4 rounded-xl bg-secondary">
            <Server className="h-8 w-8 text-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-2xl font-bold text-foreground truncate">
              {identity?.name || "MikroTik"}
            </h3>
            <p className="text-muted-foreground">
              {routerboard?.model || resources?.board_name || "RouterOS Device"}
            </p>
            <div className="flex flex-wrap items-center gap-3 mt-3">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary text-foreground">
                  {resources?.version || "Unknown"}
                </span>
                {firmwareUpdate?.update_available && (
                  <a
                    href={firmwareUpdate.link || "https://mikrotik.com/download"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                    title={`Update available: ${firmwareUpdate.latest_version}`}
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" />
                    {firmwareUpdate.latest_version}
                  </a>
                )}
              </div>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary text-muted-foreground">
                {resources?.architecture_name || "Unknown arch"}
              </span>
              {license && (
                <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary text-foreground">
                  Level {license.level || license.nlevel || "?"}
                </span>
              )}
            </div>
          </div>
          <div className="text-right hidden sm:block">
            <div className="text-sm text-muted-foreground">Uptime</div>
            <div className="text-lg font-semibold text-foreground">{resources?.uptime || "-"}</div>
          </div>
        </div>
      </div>

      {/* Resource Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CPU */}
        <div className="bg-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-lg ${cpuLoad > 80 ? "bg-destructive/20" : "bg-secondary"}`}>
                <Cpu className={`h-5 w-5 ${cpuLoad > 80 ? "text-destructive" : "text-foreground"}`} />
              </div>
              <div>
                <div className="text-sm font-medium text-foreground">CPU</div>
                <div className="text-xs text-muted-foreground">
                  {resources?.cpu_count || "1"} core{parseInt(resources?.cpu_count || "1") > 1 ? "s" : ""}
                </div>
              </div>
            </div>
            <div className={`text-2xl font-bold ${cpuLoad > 80 ? "text-destructive" : "text-foreground"}`}>
              {cpuLoad}%
            </div>
          </div>
          <div className="w-full bg-secondary rounded-full h-2.5">
            <div
              className={`h-2.5 rounded-full transition-all duration-500 ${
                cpuLoad > 80 ? "bg-destructive" : "bg-primary"
              }`}
              style={{ width: `${cpuLoad}%` }}
            />
          </div>
          {cpuTemp && (
            <div className="flex items-center gap-1.5 mt-3 text-xs text-muted-foreground">
              <Thermometer className="h-3.5 w-3.5" />
              <span>{cpuTemp}</span>
            </div>
          )}
        </div>

        {/* Memory */}
        <div className="bg-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-lg ${memoryPercent > 80 ? "bg-destructive/20" : "bg-secondary"}`}>
                <MemoryStick className={`h-5 w-5 ${memoryPercent > 80 ? "text-destructive" : "text-foreground"}`} />
              </div>
              <div>
                <div className="text-sm font-medium text-foreground">Memory</div>
                <div className="text-xs text-muted-foreground">
                  {formatBytes(parseBytes(resources?.total_memory))}
                </div>
              </div>
            </div>
            <div className={`text-2xl font-bold ${memoryPercent > 80 ? "text-destructive" : "text-foreground"}`}>
              {memoryPercent}%
            </div>
          </div>
          <div className="w-full bg-secondary rounded-full h-2.5">
            <div
              className={`h-2.5 rounded-full transition-all duration-500 ${
                memoryPercent > 80 ? "bg-destructive" : "bg-primary"
              }`}
              style={{ width: `${memoryPercent}%` }}
            />
          </div>
          <div className="flex justify-between mt-3 text-xs text-muted-foreground">
            <span>Free: {formatBytes(parseBytes(resources?.free_memory))}</span>
          </div>
        </div>

        {/* Storage */}
        <div className="bg-card rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className={`p-2.5 rounded-lg ${storagePercent > 80 ? "bg-destructive/20" : "bg-secondary"}`}>
                <HardDrive className={`h-5 w-5 ${storagePercent > 80 ? "text-destructive" : "text-foreground"}`} />
              </div>
              <div>
                <div className="text-sm font-medium text-foreground">Storage</div>
                <div className="text-xs text-muted-foreground">
                  {formatBytes(parseBytes(resources?.total_hdd_space))}
                </div>
              </div>
            </div>
            <div className={`text-2xl font-bold ${storagePercent > 80 ? "text-destructive" : "text-foreground"}`}>
              {storagePercent}%
            </div>
          </div>
          <div className="w-full bg-secondary rounded-full h-2.5">
            <div
              className={`h-2.5 rounded-full transition-all duration-500 ${
                storagePercent > 80 ? "bg-destructive" : "bg-primary"
              }`}
              style={{ width: `${storagePercent}%` }}
            />
          </div>
          <div className="flex justify-between mt-3 text-xs text-muted-foreground">
            <span>Free: {formatBytes(parseBytes(resources?.free_hdd_space))}</span>
          </div>
        </div>
      </div>

      {/* Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Hardware & Firmware */}
        <div className="bg-card rounded-xl p-5">
          <h4 className="text-sm font-medium text-foreground mb-4 flex items-center gap-2">
            <Cpu className="h-4 w-4 text-muted-foreground" />
            Hardware & Firmware
          </h4>
          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">Model</span>
              <span className="text-sm font-medium text-foreground">
                {routerboard?.model || resources?.board_name || "-"}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">Serial Number</span>
              <code className="text-sm text-foreground bg-secondary px-2 py-0.5 rounded">
                {routerboard?.serial_number || "-"}
              </code>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">Firmware</span>
              <span className="text-sm font-medium text-foreground">
                {routerboard?.current_firmware || "-"}
              </span>
            </div>
            {needsUpgrade && (
              <div className="flex justify-between items-center py-2 bg-yellow-500/10 -mx-5 px-5 rounded-lg">
                <span className="text-sm text-yellow-400">Firmware Upgrade Available</span>
                <span className="text-sm font-medium text-yellow-400">
                  {routerboard?.upgrade_firmware}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">RouterOS Version</span>
              <span className="text-sm font-medium text-foreground">
                {resources?.version || "-"}
              </span>
            </div>
            {firmwareUpdate?.update_available && (
              <div className="flex justify-between items-center py-2 bg-primary/10 -mx-5 px-5 rounded-lg">
                <span className="text-sm text-primary flex items-center gap-2">
                  <ArrowUpCircle className="h-4 w-4" />
                  New RouterOS Available
                </span>
                <a
                  href={firmwareUpdate.link || "https://mikrotik.com/download"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-primary hover:underline"
                >
                  {firmwareUpdate.latest_version}
                </a>
              </div>
            )}
            <div className="flex justify-between items-center py-2">
              <span className="text-sm text-muted-foreground">Platform</span>
              <span className="text-sm font-medium text-foreground">
                {resources?.platform || "-"}
              </span>
            </div>
          </div>
        </div>

        {/* License & Time */}
        <div className="bg-card rounded-xl p-5">
          <h4 className="text-sm font-medium text-foreground mb-4 flex items-center gap-2">
            <Shield className="h-4 w-4 text-muted-foreground" />
            License & System
          </h4>
          <div className="space-y-3">
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">License Level</span>
              <span className="px-2.5 py-1 rounded-lg text-xs font-medium bg-secondary text-foreground">
                Level {license?.level || license?.nlevel || "Free"}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">Software ID</span>
              <code className="text-sm text-foreground bg-secondary px-2 py-0.5 rounded">
                {license?.software_id || "-"}
              </code>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">System Time</span>
              <span className="text-sm font-medium text-foreground">
                {clock?.time || "-"}
              </span>
            </div>
            <div className="flex justify-between items-center py-2 border-b border-border/50">
              <span className="text-sm text-muted-foreground">Date</span>
              <span className="text-sm font-medium text-foreground">
                {clock?.date || "-"}
              </span>
            </div>
            <div className="flex justify-between items-center py-2">
              <span className="text-sm text-muted-foreground">Timezone</span>
              <span className="text-sm font-medium text-foreground">
                {clock?.["time-zone-name"] || "-"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Health Sensors (if available) */}
      {(cpuTemp || boardTemp || voltage) && (
        <div className="bg-card rounded-xl p-5">
          <h4 className="text-sm font-medium text-foreground mb-4 flex items-center gap-2">
            <Activity className="h-4 w-4 text-muted-foreground" />
            Health Sensors
          </h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {cpuTemp && (
              <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
                <Thermometer className="h-5 w-5 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">CPU Temp</div>
                  <div className="text-sm font-medium text-foreground">{cpuTemp}</div>
                </div>
              </div>
            )}
            {boardTemp && (
              <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
                <Thermometer className="h-5 w-5 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">Board Temp</div>
                  <div className="text-sm font-medium text-foreground">{boardTemp}</div>
                </div>
              </div>
            )}
            {voltage && (
              <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
                <Zap className="h-5 w-5 text-muted-foreground" />
                <div>
                  <div className="text-xs text-muted-foreground">Voltage</div>
                  <div className="text-sm font-medium text-foreground">{voltage}</div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
