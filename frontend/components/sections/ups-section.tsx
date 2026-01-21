"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Battery, BatteryCharging, Plug, AlertTriangle, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface UpsStatus {
  name?: string
  model?: string
  serial?: string
  runtime_left?: string
  battery_charge?: string
  battery_voltage?: string
  battery_temperature?: string
  line_voltage?: string
  load?: string
  nominal_battery_voltage?: string
  on_battery?: string
  on_line?: string
  alarm?: string
  hid_self_test?: string
  replace_battery?: string
  offline?: string
}

interface UpsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function UpsSection({ deviceId }: UpsSectionProps) {
  const [status, setStatus] = useState<UpsStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/ups/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setStatus(data as UpsStatus)
      } else {
        setStatus(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch UPS data")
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

  if (!status) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">UPS</h2>
          <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Battery className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No UPS connected</p>
          <p className="text-sm mt-2">Connect a USB UPS to monitor power status</p>
        </div>
      </div>
    )
  }

  const onBattery = status.on_battery === "true"
  const hasAlarm = status.alarm === "true"
  const batteryCharge = parseInt(status.battery_charge || "0") || 0
  const load = parseInt(status.load || "0") || 0

  const getBatteryColor = (charge: number) => {
    if (charge > 75) return "text-foreground"
    if (charge > 40) return "text-muted-foreground"
    return "text-muted-foreground"
  }

  const getBatteryBg = (charge: number) => {
    if (charge > 75) return "bg-secondary"
    if (charge > 40) return "bg-secondary"
    return "bg-secondary"
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">UPS</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Status Card */}
      <div className="bg-card rounded-lg p-4">
        <div className="flex items-center gap-3 mb-4">
          <div className={`p-2 rounded-lg ${onBattery ? "bg-secondary" : "bg-secondary"}`}>
            {onBattery ? (
              <Battery className="h-5 w-5 text-muted-foreground" />
            ) : (
              <BatteryCharging className="h-5 w-5 text-foreground" />
            )}
          </div>
          <div>
            <div className="font-medium text-foreground">{status.model || status.name || "UPS"}</div>
            <div className="text-sm text-muted-foreground">
              {status.serial || "Unknown serial"}
            </div>
          </div>
          <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
            onBattery ? "bg-secondary text-muted-foreground" : "bg-secondary text-foreground"
          }`}>
            {onBattery ? "On Battery" : "On Line"}
          </span>
        </div>

        {hasAlarm && (
          <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 rounded-lg flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            <span className="text-sm text-red-400">UPS Alarm Active</span>
          </div>
        )}

        {status.replace_battery === "true" && (
          <div className="mb-4 p-3 bg-orange-500/10 border border-orange-500/20 rounded-lg flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-yellow-400" />
            <span className="text-sm text-yellow-400">Battery replacement recommended</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Battery Charge */}
          <div className={`p-3 rounded-lg ${getBatteryBg(batteryCharge)}`}>
            <div className="flex items-center gap-2 mb-1">
              <Battery className={`h-4 w-4 ${getBatteryColor(batteryCharge)}`} />
              <span className="text-sm text-muted-foreground">Battery</span>
            </div>
            <div className={`text-2xl font-bold ${getBatteryColor(batteryCharge)}`}>
              {batteryCharge}%
            </div>
          </div>

          {/* Runtime */}
          <div className="p-3 bg-secondary rounded-lg">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Runtime</span>
            </div>
            <div className="text-2xl font-bold text-foreground">
              {status.runtime_left || "-"}
            </div>
          </div>

          {/* Load */}
          <div className={`p-3 rounded-lg ${load > 80 ? "bg-red-500/20" : load > 60 ? "bg-yellow-500/20" : "bg-secondary"}`}>
            <div className="flex items-center gap-2 mb-1">
              <Plug className={`h-4 w-4 ${load > 80 ? "text-red-400" : load > 60 ? "text-yellow-400" : "text-muted-foreground"}`} />
              <span className="text-sm text-muted-foreground">Load</span>
            </div>
            <div className={`text-2xl font-bold ${load > 80 ? "text-red-400" : load > 60 ? "text-yellow-400" : "text-foreground"}`}>
              {load}%
            </div>
          </div>

          {/* Line Voltage */}
          <div className="p-3 bg-secondary rounded-lg">
            <div className="flex items-center gap-2 mb-1">
              <Plug className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Line Voltage</span>
            </div>
            <div className="text-2xl font-bold text-foreground">
              {status.line_voltage || "-"}V
            </div>
          </div>
        </div>
      </div>

      {/* Battery Details */}
      <div className="bg-card rounded-lg p-4">
        <h3 className="font-medium text-foreground mb-3">Battery Details</h3>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <div className="text-muted-foreground">Voltage</div>
            <div className="text-foreground font-medium">{status.battery_voltage || "-"}V</div>
          </div>
          <div>
            <div className="text-muted-foreground">Nominal Voltage</div>
            <div className="text-foreground font-medium">{status.nominal_battery_voltage || "-"}V</div>
          </div>
          <div>
            <div className="text-muted-foreground">Temperature</div>
            <div className="text-foreground font-medium">{status.battery_temperature || "-"}°C</div>
          </div>
        </div>
      </div>
    </div>
  )
}
