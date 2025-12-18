"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Wifi, WifiOff, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface WirelessInterfaceData {
  _index?: string
  name?: string
  default_name?: string
  mtu?: string
  mac_address?: string
  arp?: string
  mode?: string
  ssid?: string
  band?: string
  channel_width?: string
  frequency?: string
  scan_list?: string
  wireless_protocol?: string
  security_profile?: string
  rate_set?: string
  running?: string
  disabled?: string
}

interface WirelessRegistrationData {
  _index?: string
  interface?: string
  mac_address?: string
  ap?: string
  signal_strength?: string
  signal_to_noise?: string
  tx_rate?: string
  rx_rate?: string
  uptime?: string
  last_activity?: string
  bytes?: string
  packets?: string
}

interface WirelessSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "interfaces" | "registrations"

export function WirelessSection({ deviceId, refreshKey }: WirelessSectionProps) {
  const [interfaces, setInterfaces] = useState<WirelessInterfaceData[]>([])
  const [registrations, setRegistrations] = useState<WirelessRegistrationData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("interfaces")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredInterfaces = interfaces.filter(iface => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      iface.name?.toLowerCase().includes(query) ||
      iface.ssid?.toLowerCase().includes(query) ||
      iface.mac_address?.toLowerCase().includes(query) ||
      iface.mode?.toLowerCase().includes(query) ||
      iface.frequency?.toLowerCase().includes(query)
    )
  })

  const filteredRegistrations = registrations.filter(reg => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      reg.interface?.toLowerCase().includes(query) ||
      reg.mac_address?.toLowerCase().includes(query) ||
      reg.signal_strength?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "interfaces") {
        const result = await api.executeCommand(deviceId, "/interface/wireless/print detail")
        if (result.success && result.data) {
          setInterfaces(result.data as WirelessInterfaceData[])
        } else {
          setError(result.error || "Failed to fetch wireless interfaces")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/wireless/registration-table/print detail")
        if (result.success && result.data) {
          setRegistrations(result.data as WirelessRegistrationData[])
        } else {
          setError(result.error || "Failed to fetch registrations")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch wireless data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(activeTab, false)
    }
  }, [refreshKey, fetchData, activeTab])

  const isRunning = (iface: WirelessInterfaceData) => iface.running === "true"
  const isDisabled = (iface: WirelessInterfaceData) => iface.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchData()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Wireless ({activeTab === "interfaces" ? filteredInterfaces.length : filteredRegistrations.length}{searchQuery && ` of ${activeTab === "interfaces" ? interfaces.length : registrations.length}`})
        </h2>
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("interfaces")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "interfaces" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Interfaces
        </button>
        <button
          onClick={() => setActiveTab("registrations")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "registrations" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Registrations
        </button>
      </div>

      {activeTab === "interfaces" ? (
        filteredInterfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            {searchQuery ? `No interfaces match "${searchQuery}"` : "No wireless interfaces found"}
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Mode</th>
                    <th className="p-4 text-left font-medium">SSID</th>
                    <th className="p-4 text-left font-medium">Band</th>
                    <th className="p-4 text-left font-medium">Frequency</th>
                    <th className="p-4 text-left font-medium">MAC Address</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInterfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        isDisabled(iface) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Wifi className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground capitalize">{iface.mode || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{iface.ssid || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.band || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.frequency || "-"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{iface.mac_address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                            isDisabled(iface)
                              ? "bg-secondary text-muted-foreground"
                              : isRunning(iface)
                              ? "bg-secondary text-foreground"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {isDisabled(iface) ? (
                            <>
                              <WifiOff className="h-3 w-3" />
                              disabled
                            </>
                          ) : isRunning(iface) ? (
                            <>
                              <Wifi className="h-3 w-3" />
                              running
                            </>
                          ) : (
                            <>
                              <WifiOff className="h-3 w-3" />
                              down
                            </>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredRegistrations.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          {searchQuery ? `No registrations match "${searchQuery}"` : "No wireless clients registered"}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Signal</th>
                  <th className="p-4 text-left font-medium">TX Rate</th>
                  <th className="p-4 text-left font-medium">RX Rate</th>
                  <th className="p-4 text-left font-medium">Uptime</th>
                </tr>
              </thead>
              <tbody>
                {filteredRegistrations.map((reg, idx) => (
                  <tr
                    key={`${reg.mac_address}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{reg._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{reg.interface || "-"}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{reg.mac_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{reg.signal_strength || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{reg.tx_rate || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{reg.rx_rate || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{reg.uptime || "-"}</span>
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
