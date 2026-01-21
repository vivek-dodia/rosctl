"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Monitor, Sun, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface LcdSettings {
  enabled?: string
  backlight_timeout?: string
  contrast?: string
  default_screen?: string
  read_only_mode?: string
  touch_screen?: string
  time_interval?: string
}

interface LcdScreen {
  _index?: string
  name?: string
  text?: string
  duration?: string
  disabled?: string
}

interface LcdSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "screens"

export function LcdSection({ deviceId }: LcdSectionProps) {
  const [settings, setSettings] = useState<LcdSettings | null>(null)
  const [screens, setScreens] = useState<LcdScreen[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/lcd/print")
        if (result.success && result.data) {
          const data = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(data as LcdSettings)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/lcd/screen/print")
        if (result.success && result.data) {
          setScreens(result.data as LcdScreen[])
        } else {
          setScreens([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch LCD data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const isEnabled = settings?.enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          LCD Panel
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("settings")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "settings" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Monitor className="h-4 w-4" />
          Settings
        </button>
        <button
          onClick={() => setActiveTab("screens")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "screens" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Clock className="h-4 w-4" />
          Screens ({screens.length})
        </button>
      </div>

      {activeTab === "settings" ? (
        !settings ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Monitor className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No LCD panel on this device</p>
            <p className="text-sm mt-2">This device may not have an LCD screen</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <Monitor className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">LCD Display</div>
                <div className="text-sm text-muted-foreground">
                  {settings.touch_screen === "true" ? "Touch screen enabled" : "Touch screen disabled"}
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isEnabled ? "Enabled" : "Disabled"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
                <Sun className="h-4 w-4 text-yellow-400" />
                <div>
                  <div className="text-sm text-muted-foreground">Backlight Timeout</div>
                  <div className="text-foreground font-medium">{settings.backlight_timeout || "never"}</div>
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Contrast</div>
                <div className="text-foreground font-medium">{settings.contrast || "50"}%</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Default Screen</div>
                <div className="text-foreground font-medium">{settings.default_screen || "-"}</div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-sm text-muted-foreground">Read Only</div>
                <div className="text-foreground font-medium">{settings.read_only_mode === "true" ? "Yes" : "No"}</div>
              </div>
            </div>
          </div>
        )
      ) : (
        screens.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Clock className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No LCD screens configured</p>
            <p className="text-sm mt-2">Configure screens to display information on the LCD</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Text/Content</th>
                    <th className="p-4 text-left font-medium">Duration</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {screens.map((screen, idx) => (
                    <tr
                      key={`${screen.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        screen.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{screen._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm font-medium text-foreground">{screen.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-xs text-muted-foreground bg-secondary px-2 py-1 rounded max-w-xs truncate block">
                          {screen.text || "-"}
                        </code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{screen.duration || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          screen.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {screen.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
