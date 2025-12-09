"use client"

import { useEffect, useState } from "react"
import { Network, Wifi, ArrowUp, ArrowDown, Loader2 } from "lucide-react"
import { api, Device } from "@/lib/api"
import Link from "next/link"

interface InterfaceData {
  name?: string
  type?: string
  running?: string
  disabled?: string
  "rx-byte"?: string
  "tx-byte"?: string
  rx_byte?: string
  tx_byte?: string
}

interface DeviceInterfaces {
  device: Device
  interfaces: InterfaceData[]
  totalRx: number
  totalTx: number
  interfaceCount: number
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB", "TB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i]
}

export function InterfaceOverview() {
  const [deviceInterfaces, setDeviceInterfaces] = useState<DeviceInterfaces[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchData = async () => {
      try {
        const result = await api.getDevices()
        const onlineDevices = result.devices.filter(d => d.status === "online")

        if (onlineDevices.length === 0) {
          setLoading(false)
          return
        }

        const interfaceData: DeviceInterfaces[] = []

        for (const device of onlineDevices.slice(0, 4)) {
          try {
            // Try to get interface stats
            const ifaceResult = await api.executeCommand(device.id, "/interface/print")

            if (ifaceResult.success && ifaceResult.data && ifaceResult.data.length > 0) {
              const interfaces = ifaceResult.data as InterfaceData[]
              const runningInterfaces = interfaces.filter(i => i.running === "true" && i.disabled !== "true")

              let totalRx = 0
              let totalTx = 0

              for (const iface of interfaces) {
                // Handle both kebab-case and snake_case
                const rxBytes = iface["rx-byte"] || iface.rx_byte || "0"
                const txBytes = iface["tx-byte"] || iface.tx_byte || "0"
                totalRx += parseInt(rxBytes, 10) || 0
                totalTx += parseInt(txBytes, 10) || 0
              }

              interfaceData.push({
                device,
                interfaces: runningInterfaces.slice(0, 4),
                totalRx,
                totalTx,
                interfaceCount: runningInterfaces.length,
              })
            } else {
              // Even if we can't get interface details, show the device
              interfaceData.push({
                device,
                interfaces: [],
                totalRx: 0,
                totalTx: 0,
                interfaceCount: 0,
              })
            }
          } catch (err) {
            console.error(`Failed to fetch interfaces for ${device.host}:`, err)
            // Still add the device even if interface fetch fails
            interfaceData.push({
              device,
              interfaces: [],
              totalRx: 0,
              totalTx: 0,
              interfaceCount: 0,
            })
          }
        }

        setDeviceInterfaces(interfaceData)
      } catch (err) {
        console.error("Failed to fetch devices:", err)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  const getDisplayName = (device: Device) => {
    return device.identity || device.name || device.host
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-3 p-4 bg-card rounded-lg h-full">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Interface Traffic</h2>
        <div className="flex-1 flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </div>
    )
  }

  if (deviceInterfaces.length === 0) {
    return (
      <div className="flex flex-col gap-3 p-4 bg-card rounded-lg h-full">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Interface Traffic</h2>
        <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
          <Network className="h-8 w-8 text-muted-foreground/50 mb-2" />
          <p className="text-sm text-muted-foreground">No online devices</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3 p-4 bg-card rounded-lg h-full">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">Interface Traffic</h2>

      <div className="flex flex-col gap-3">
        {deviceInterfaces.map(({ device, interfaces, totalRx, totalTx, interfaceCount }) => (
          <Link
            key={device.id}
            href={`/devices/${device.id}`}
            className="p-3 bg-secondary hover:bg-accent rounded-lg transition-colors"
          >
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-foreground">{getDisplayName(device)}</span>
                <span className="text-xs text-muted-foreground">
                  {interfaceCount > 0 ? `${interfaceCount} interfaces` : ""}
                </span>
              </div>
              {(totalRx > 0 || totalTx > 0) && (
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <ArrowDown className="h-3 w-3 text-foreground" />
                    {formatBytes(totalRx)}
                  </span>
                  <span className="flex items-center gap-1">
                    <ArrowUp className="h-3 w-3 text-[#4ADE80]" />
                    {formatBytes(totalTx)}
                  </span>
                </div>
              )}
            </div>
            {interfaces.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {interfaces.map((iface, idx) => (
                  <span
                    key={iface.name || idx}
                    className="inline-flex items-center gap-1 px-2 py-0.5 bg-background rounded text-xs text-muted-foreground"
                  >
                    {iface.type === "wlan" || iface.type === "wireless" ? (
                      <Wifi className="h-3 w-3" />
                    ) : (
                      <Network className="h-3 w-3" />
                    )}
                    {iface.name}
                  </span>
                ))}
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  )
}
