"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Thermometer, Zap, Fan, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface HealthData {
  _index?: string
  name?: string
  value?: string
  type?: string
}

interface HealthSectionProps {
  deviceId: number
  refreshKey?: number
}

function getHealthIcon(name: string = "") {
  const lowerName = name.toLowerCase()
  if (lowerName.includes("temp")) return <Thermometer className="h-5 w-5 text-foreground" />
  if (lowerName.includes("volt") || lowerName.includes("power")) return <Zap className="h-5 w-5 text-foreground" />
  if (lowerName.includes("fan") || lowerName.includes("speed")) return <Fan className="h-5 w-5 text-muted-foreground" />
  return <Activity className="h-5 w-5 text-foreground" />
}

function formatValue(name: string = "", value: string = ""): string {
  if (!value) return "-"
  const lowerName = name.toLowerCase()
  if (lowerName.includes("temp")) return `${value}°C`
  if (lowerName.includes("volt")) return `${value}V`
  if (lowerName.includes("fan") || lowerName.includes("speed")) return `${value} RPM`
  if (lowerName.includes("power")) return `${value}W`
  return value
}

function getValueColor(name: string = "", value: string = ""): string {
  const lowerName = name.toLowerCase()
  const numValue = parseFloat(value)

  if (lowerName.includes("temp") && !isNaN(numValue)) {
    if (numValue > 80) return "text-foreground"
    if (numValue > 60) return "text-muted-foreground"
    return "text-foreground"
  }
  return "text-foreground"
}

export function HealthSection({ deviceId }: HealthSectionProps) {
  const [health, setHealth] = useState<HealthData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchHealth = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/health/print")
      if (result.success && result.data) {
        setHealth(result.data as HealthData[])
      } else {
        setError(result.error || "Failed to fetch health data")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch health data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000,
    onRefresh: () => fetchHealth(false),
  })

  useEffect(() => {
    fetchHealth(true)
  }, [fetchHealth])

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
        <Button variant="outline" size="sm" onClick={() => fetchHealth(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  if (health.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-foreground">System Health</h2>
        </div>
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Activity className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No health sensors available on this device</p>
          <p className="text-sm mt-2">Health monitoring is available on hardware with sensors (CCR, CRS, etc.)</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Health ({health.length} sensors)</h2>
        <Button variant="outline" size="sm" onClick={() => fetchHealth(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {health.map((item, idx) => (
          <div
            key={`${item.name}-${idx}`}
            className="bg-card rounded-lg p-4 border border-border"
          >
            <div className="flex items-center gap-3">
              {getHealthIcon(item.name)}
              <div className="flex-1">
                <p className="text-sm text-muted-foreground">{item.name || "Unknown"}</p>
                <p className={`text-2xl font-semibold ${getValueColor(item.name, item.value)}`}>
                  {formatValue(item.name, item.value)}
                </p>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
