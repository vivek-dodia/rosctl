"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Lightbulb, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface LedSettings {
  all_leds_off?: string
}

interface Led {
  _index?: string
  leds?: string
  type?: string
  interface?: string
  modem_signal_treshold?: string
  disabled?: string
}

interface LedsSectionProps {
  deviceId: number
}

export function LedsSection({ deviceId }: LedsSectionProps) {
  const [settings, setSettings] = useState<LedSettings | null>(null)
  const [leds, setLeds] = useState<Led[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [settingsResult, ledsResult] = await Promise.all([
        api.executeCommand(deviceId, "/system/leds/settings/print"),
        api.executeCommand(deviceId, "/system/leds/print")
      ])

      if (settingsResult.success && settingsResult.data) {
        const data = Array.isArray(settingsResult.data) ? settingsResult.data[0] : settingsResult.data
        setSettings(data as LedSettings)
      }
      if (ledsResult.success && ledsResult.data) {
        setLeds(ledsResult.data as Led[])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch LEDs data")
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

  const allOff = settings?.all_leds_off === "true"
  const activeCount = leds.filter(l => l.disabled !== "true").length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          LEDs ({leds.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Global Settings */}
      {settings && (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className={`p-2 rounded-lg ${allOff ? "bg-secondary" : "bg-green-500/20"}`}>
              <Lightbulb className={`h-5 w-5 ${allOff ? "text-muted-foreground" : "text-green-400"}`} />
            </div>
            <div>
              <div className="font-medium text-foreground">Global LED Control</div>
              <div className="text-sm text-muted-foreground">
                {activeCount} of {leds.length} triggers active
              </div>
            </div>
            <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
              allOff ? "bg-secondary text-muted-foreground" : "bg-green-500/20 text-green-400"
            }`}>
              {allOff ? "All LEDs Off" : "LEDs Active"}
            </span>
          </div>
        </div>
      )}

      {leds.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Lightbulb className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No LED triggers configured</p>
          <p className="text-sm mt-2">LED indicators show device and interface status</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">LED</th>
                  <th className="p-4 text-left font-medium">Type</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {leds.map((led, idx) => (
                  <tr
                    key={`${led.leds}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      led.disabled === "true" ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{led._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Lightbulb className={`h-4 w-4 ${led.disabled === "true" ? "text-muted-foreground" : "text-yellow-400"}`} />
                        <span className="text-sm font-medium text-foreground">{led.leds || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        led.type === "interface-activity" ? "bg-blue-500/20 text-blue-400" :
                        led.type === "interface-status" ? "bg-green-500/20 text-green-400" :
                        led.type === "interface-speed" ? "bg-purple-500/20 text-purple-400" :
                        led.type === "modem-signal" ? "bg-cyan-500/20 text-cyan-400" :
                        led.type === "wireless-signal-strength" ? "bg-orange-500/20 text-orange-400" :
                        "bg-secondary text-foreground"
                      }`}>
                        {led.type || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{led.interface || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        led.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-green-500/20 text-green-400"
                      }`}>
                        {led.disabled === "true" ? "Disabled" : "Enabled"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
