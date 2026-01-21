"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Network, Globe, ArrowRightLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface UpnpSettings {
  enabled?: string
  allow_disable_external_interface?: string
  show_dummy_rule?: string
}

interface UpnpInterface {
  _index?: string
  interface?: string
  type?: string
  forced_external_ip?: string
  disabled?: string
}

interface UpnpSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "interfaces"

export function UpnpSection({ deviceId }: UpnpSectionProps) {
  const [settings, setSettings] = useState<UpnpSettings | null>(null)
  const [interfaces, setInterfaces] = useState<UpnpInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/ip/upnp/print")
        if (result.success && result.data) {
          const data = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(data as UpnpSettings)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/ip/upnp/interfaces/print")
        if (result.success && result.data) {
          setInterfaces(result.data as UpnpInterface[])
        } else {
          setInterfaces([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch UPnP data")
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
          UPnP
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
          <Globe className="h-4 w-4" />
          Settings
        </button>
        <button
          onClick={() => setActiveTab("interfaces")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "interfaces" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Interfaces ({interfaces.length})
        </button>
      </div>

      {activeTab === "settings" ? (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
              <ArrowRightLeft className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
            </div>
            <div>
              <div className="font-medium text-foreground">Universal Plug and Play</div>
              <div className="text-sm text-muted-foreground">
                Automatic port forwarding for applications
              </div>
            </div>
            <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
              isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
            }`}>
              {isEnabled ? "Enabled" : "Disabled"}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 bg-secondary rounded-lg">
              <div className="text-sm text-muted-foreground">Allow Disable External</div>
              <div className="text-foreground">
                {settings?.allow_disable_external_interface === "true" ? "Yes" : "No"}
              </div>
            </div>
            <div className="p-3 bg-secondary rounded-lg">
              <div className="text-sm text-muted-foreground">Show Dummy Rule</div>
              <div className="text-foreground">
                {settings?.show_dummy_rule === "true" ? "Yes" : "No"}
              </div>
            </div>
          </div>

          {isEnabled && (
            <div className="mt-4 p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg">
              <p className="text-sm text-yellow-400">
                UPnP allows applications to automatically create port forwards.
                This can be a security risk if not properly controlled.
              </p>
            </div>
          )}
        </div>
      ) : (
        interfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No UPnP interfaces configured</p>
            <p className="text-sm mt-2">Add internal and external interfaces for UPnP</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Type</th>
                    <th className="p-4 text-left font-medium">Forced External IP</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {interfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.interface || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.type === "external"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {iface.type || "internal"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{iface.forced_external_ip || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          iface.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {iface.disabled === "true" ? "Disabled" : "Enabled"}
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
