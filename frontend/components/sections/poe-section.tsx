"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Zap, Power, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface PoePort {
  _index?: string
  name?: string
  poe_out?: string
  poe_priority?: string
  poe_voltage?: string
  poe_current?: string
  poe_out_status?: string
}

interface PoeSectionProps {
  deviceId: number
  refreshKey?: number
}

export function PoeSection({ deviceId }: PoeSectionProps) {
  const [ports, setPorts] = useState<PoePort[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/ethernet/poe/print")
      if (result.success && result.data) {
        setPorts(result.data as PoePort[])
      } else {
        setPorts([])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch PoE data")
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

  const poweringCount = ports.filter(p => p.poe_out_status === "powered-on").length
  const totalPower = ports.reduce((sum, p) => {
    if (p.poe_voltage && p.poe_current) {
      const voltage = parseFloat(p.poe_voltage) || 0
      const current = parseFloat(p.poe_current) || 0
      return sum + (voltage * current / 1000)
    }
    return sum
  }, 0)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          PoE (Power over Ethernet)
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {ports.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Zap className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No PoE ports available</p>
          <p className="text-sm mt-2">This device may not support PoE output</p>
        </div>
      ) : (
        <>
          {/* Stats */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-card rounded-lg p-3">
              <div className="text-2xl font-bold text-foreground">{ports.length}</div>
              <div className="text-sm text-muted-foreground">PoE Ports</div>
            </div>
            <div className="bg-card rounded-lg p-3">
              <div className="text-2xl font-bold text-foreground">{poweringCount}</div>
              <div className="text-sm text-muted-foreground">Powered Devices</div>
            </div>
            <div className="bg-card rounded-lg p-3">
              <div className="text-2xl font-bold text-muted-foreground">{totalPower.toFixed(1)}W</div>
              <div className="text-sm text-muted-foreground">Total Power</div>
            </div>
          </div>

          {/* Ports Table */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Port</th>
                    <th className="p-4 text-left font-medium">Mode</th>
                    <th className="p-4 text-left font-medium">Priority</th>
                    <th className="p-4 text-left font-medium">Voltage</th>
                    <th className="p-4 text-left font-medium">Current</th>
                    <th className="p-4 text-left font-medium">Power</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {ports.map((port, idx) => {
                    const voltage = parseFloat(port.poe_voltage || "0") || 0
                    const current = parseFloat(port.poe_current || "0") || 0
                    const power = (voltage * current / 1000).toFixed(1)
                    const isPowered = port.poe_out_status === "powered-on"
                    const isOff = port.poe_out === "off"

                    return (
                      <tr
                        key={`${port.name}-${idx}`}
                        className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                          isOff ? "opacity-50" : ""
                        }`}
                      >
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{port._index || idx}</span>
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <Power className={`h-4 w-4 ${isPowered ? "text-foreground" : "text-muted-foreground"}`} />
                            <span className="text-sm font-medium text-foreground">{port.name || "-"}</span>
                          </div>
                        </td>
                        <td className="p-4">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            port.poe_out === "auto-on" ? "bg-secondary text-foreground" :
                            port.poe_out === "forced-on" ? "bg-secondary text-foreground" :
                            "bg-secondary text-muted-foreground"
                          }`}>
                            {port.poe_out || "off"}
                          </span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{port.poe_priority || "10"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-foreground">{voltage > 0 ? `${voltage}V` : "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{current > 0 ? `${current}mA` : "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-foreground">{parseFloat(power) > 0 ? `${power}W` : "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                            isPowered ? "bg-secondary text-foreground" :
                            port.poe_out_status === "waiting-for-load" ? "bg-secondary text-muted-foreground" :
                            port.poe_out_status === "overload" ? "bg-secondary text-muted-foreground" :
                            "bg-secondary text-muted-foreground"
                          }`}>
                            {port.poe_out_status || "off"}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
