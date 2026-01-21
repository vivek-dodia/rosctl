"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Cpu, HardDrive, Zap, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface Routerboard {
  board_name?: string
  model?: string
  serial_number?: string
  firmware_type?: string
  factory_firmware?: string
  current_firmware?: string
  upgrade_firmware?: string
}

interface SystemRouterboardSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemRouterboardSection({ deviceId }: SystemRouterboardSectionProps) {
  const [routerboard, setRouterboard] = useState<Routerboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/routerboard/print")
      if (result.success && result.data) {
        const rbData = Array.isArray(result.data) ? result.data[0] : result.data
        setRouterboard(rbData as Routerboard)
      } else {
        setError(result.error || "Failed to fetch routerboard info")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch routerboard info")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000, // Routerboard info rarely changes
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

  const needsUpgrade = routerboard?.upgrade_firmware &&
    routerboard.upgrade_firmware !== routerboard.current_firmware

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Routerboard</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="p-3 rounded-lg bg-blue-500/20">
            <Cpu className="h-6 w-6 text-foreground" />
          </div>
          <div>
            <div className="text-xl font-medium text-foreground">
              {routerboard?.model || routerboard?.board_name || "Unknown Model"}
            </div>
            <div className="text-sm text-muted-foreground">
              S/N: {routerboard?.serial_number || "Unknown"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
            <HardDrive className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Current Firmware</div>
              <div className="text-foreground font-medium">{routerboard?.current_firmware || "-"}</div>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
            <Info className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Factory Firmware</div>
              <div className="text-foreground font-medium">{routerboard?.factory_firmware || "-"}</div>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
            <Zap className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Firmware Type</div>
              <div className="text-foreground font-medium">{routerboard?.firmware_type || "-"}</div>
            </div>
          </div>

          {routerboard?.upgrade_firmware && (
            <div className={`flex items-center gap-3 p-3 rounded-lg ${
              needsUpgrade ? "bg-yellow-500/10 border border-yellow-500/30" : "bg-secondary/50"
            }`}>
              <Zap className={`h-5 w-5 ${needsUpgrade ? "text-yellow-400" : "text-muted-foreground"}`} />
              <div>
                <div className="text-sm text-muted-foreground">Upgrade Available</div>
                <div className={`font-medium ${needsUpgrade ? "text-yellow-400" : "text-foreground"}`}>
                  {routerboard.upgrade_firmware}
                </div>
              </div>
              {needsUpgrade && (
                <span className="ml-auto px-2 py-0.5 rounded text-xs font-medium bg-yellow-500/20 text-yellow-400">
                  Update Available
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
