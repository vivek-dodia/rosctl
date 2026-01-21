"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Bluetooth, Radio, Wifi, Signal, Activity } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface BluetoothDevice {
  _index?: string
  name?: string
  address?: string
  rssi?: string
  type?: string
  manufacturer_data?: string
  service_uuids?: string
}

interface LoraInterface {
  _index?: string
  name?: string
  mode?: string
  network?: string
  antenna_gain?: string
  channel_plan?: string
  disabled?: string
}

interface IotSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "bluetooth" | "lora"

export function IotSection({ deviceId }: IotSectionProps) {
  const [bluetoothDevices, setBluetoothDevices] = useState<BluetoothDevice[]>([])
  const [loraInterfaces, setLoraInterfaces] = useState<LoraInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("bluetooth")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "bluetooth") {
        const result = await api.executeCommand(deviceId, "/iot/bluetooth/scanners/print")
        if (result.success && result.data) {
          setBluetoothDevices(result.data as BluetoothDevice[])
        } else {
          setBluetoothDevices([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/iot/lora/print")
        if (result.success && result.data) {
          setLoraInterfaces(result.data as LoraInterface[])
        } else {
          setLoraInterfaces([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IoT data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const getCurrentCount = () => {
    return activeTab === "bluetooth" ? bluetoothDevices.length : loraInterfaces.length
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
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const getRssiColor = (rssi: string) => {
    const value = parseInt(rssi) || -100
    if (value > -50) return "text-foreground"
    if (value > -70) return "text-muted-foreground"
    return "text-muted-foreground"
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          IoT ({getCurrentCount()})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("bluetooth")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "bluetooth" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Bluetooth className="h-4 w-4" />
          Bluetooth
        </button>
        <button
          onClick={() => setActiveTab("lora")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "lora" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Radio className="h-4 w-4" />
          LoRa
        </button>
      </div>

      {activeTab === "bluetooth" ? (
        bluetoothDevices.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Bluetooth className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No Bluetooth devices detected</p>
            <p className="text-sm mt-2">Enable scanning to discover nearby Bluetooth devices</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Address</th>
                    <th className="p-4 text-left font-medium">RSSI</th>
                    <th className="p-4 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {bluetoothDevices.map((device, idx) => (
                    <tr
                      key={`${device.address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{device._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Bluetooth className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{device.name || "Unknown"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{device.address || "-"}</code>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-1">
                          <Signal className={`h-4 w-4 ${getRssiColor(device.rssi || "-100")}`} />
                          <span className={`text-sm ${getRssiColor(device.rssi || "-100")}`}>
                            {device.rssi || "-"} dBm
                          </span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {device.type || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        loraInterfaces.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Radio className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No LoRa interfaces configured</p>
            <p className="text-sm mt-2">LoRa provides long-range low-power wireless communication</p>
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
                    <th className="p-4 text-left font-medium">Network</th>
                    <th className="p-4 text-left font-medium">Channel Plan</th>
                    <th className="p-4 text-left font-medium">Antenna Gain</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {loraInterfaces.map((iface, idx) => (
                    <tr
                      key={`${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        iface.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Radio className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {iface.mode || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.network || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.channel_plan || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{iface.antenna_gain || "0"} dBi</span>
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
