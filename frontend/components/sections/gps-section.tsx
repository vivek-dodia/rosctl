"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, MapPin, Compass, Signal, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface GpsSettings {
  enabled?: string
  port?: string
  channel?: string
  init_channel?: string
  init_string?: string
  set_system_time?: string
}

interface GpsCoordinates {
  valid?: string
  latitude?: string
  longitude?: string
  altitude?: string
  speed?: string
  destination_bearing?: string
  true_bearing?: string
  magnetic_bearing?: string
  date_and_time?: string
  satellites?: string
}

interface GpsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function GpsSection({ deviceId }: GpsSectionProps) {
  const [settings, setSettings] = useState<GpsSettings | null>(null)
  const [coordinates, setCoordinates] = useState<GpsCoordinates | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [settingsResult, coordsResult] = await Promise.all([
        api.executeCommand(deviceId, "/system/gps/print"),
        api.executeCommand(deviceId, "/system/gps/monitor once")
      ])

      if (settingsResult.success && settingsResult.data) {
        const data = Array.isArray(settingsResult.data) ? settingsResult.data[0] : settingsResult.data
        setSettings(data as GpsSettings)
      }
      if (coordsResult.success && coordsResult.data) {
        const data = Array.isArray(coordsResult.data) ? coordsResult.data[0] : coordsResult.data
        setCoordinates(data as GpsCoordinates)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch GPS data")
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

  const isEnabled = settings?.enabled === "true"
  const hasValidFix = coordinates?.valid === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          GPS
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!settings ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <MapPin className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>GPS not available on this device</p>
          <p className="text-sm mt-2">This device may not have GPS hardware</p>
        </div>
      ) : (
        <>
          {/* Settings Card */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <MapPin className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">GPS Receiver</div>
                <div className="text-sm text-muted-foreground">
                  Port: {settings.port || "Not configured"}
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-muted-foreground">Channel</div>
                <div className="text-foreground font-medium">{settings.channel || "-"}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Set System Time</div>
                <div className="text-foreground font-medium">{settings.set_system_time === "true" ? "Yes" : "No"}</div>
              </div>
            </div>
          </div>

          {/* Coordinates Card */}
          {isEnabled && (
            <div className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-4">
                <Compass className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">Current Position</span>
                <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                  hasValidFix ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                }`}>
                  {hasValidFix ? "Valid Fix" : "Acquiring"}
                </span>
              </div>

              {hasValidFix && coordinates ? (
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-secondary rounded-lg">
                    <div className="text-sm text-muted-foreground">Latitude</div>
                    <div className="text-foreground font-mono">{coordinates.latitude || "-"}</div>
                  </div>
                  <div className="p-3 bg-secondary rounded-lg">
                    <div className="text-sm text-muted-foreground">Longitude</div>
                    <div className="text-foreground font-mono">{coordinates.longitude || "-"}</div>
                  </div>
                  <div className="p-3 bg-secondary rounded-lg">
                    <div className="text-sm text-muted-foreground">Altitude</div>
                    <div className="text-foreground font-mono">{coordinates.altitude || "-"}</div>
                  </div>
                  <div className="p-3 bg-secondary rounded-lg">
                    <div className="text-sm text-muted-foreground">Speed</div>
                    <div className="text-foreground font-mono">{coordinates.speed || "0"} km/h</div>
                  </div>
                  <div className="p-3 bg-secondary rounded-lg flex items-center gap-2">
                    <Signal className="h-4 w-4 text-foreground" />
                    <div>
                      <div className="text-sm text-muted-foreground">Satellites</div>
                      <div className="text-foreground font-medium">{coordinates.satellites || "0"}</div>
                    </div>
                  </div>
                  <div className="p-3 bg-secondary rounded-lg flex items-center gap-2">
                    <Clock className="h-4 w-4 text-foreground" />
                    <div>
                      <div className="text-sm text-muted-foreground">GPS Time</div>
                      <div className="text-foreground font-medium text-xs">{coordinates.date_and_time || "-"}</div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="text-center text-muted-foreground py-4">
                  <Signal className="h-8 w-8 mx-auto mb-2 opacity-50 animate-pulse" />
                  <p className="text-sm">Waiting for satellite fix...</p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
