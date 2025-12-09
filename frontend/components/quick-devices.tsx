"use client"

import { useEffect, useState } from "react"
import { ChevronRight, Loader2, Server } from "lucide-react"
import Link from "next/link"
import { Status } from "@/components/ui/status"
import { api, Device } from "@/lib/api"

export function QuickDevices() {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchDevices = async () => {
      try {
        const result = await api.getDevices({ limit: 5 })
        setDevices(result.devices)
      } catch (err) {
        console.error("Failed to fetch devices:", err)
      } finally {
        setLoading(false)
      }
    }

    fetchDevices()
  }, [])

  const getDisplayName = (device: Device) => {
    return device.identity || device.name || device.host
  }

  const getStatusType = (status: string) => {
    if (status === "online") return "online"
    if (status === "offline") return "offline"
    return "unknown"
  }

  return (
    <div className="flex flex-col gap-3 p-4 bg-card rounded-lg">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight text-foreground">Quick Access</h2>
        <Link href="/devices" className="text-sm font-medium text-foreground hover:underline flex items-center gap-1">
          View All <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : devices.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <Server className="h-8 w-8 text-muted-foreground/50 mb-2" />
          <p className="text-sm text-muted-foreground">No devices yet</p>
          <Link href="/devices" className="text-sm text-foreground hover:underline mt-1">
            Add your first device
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {devices.map((device) => (
            <Link
              key={device.id}
              href={`/devices/${device.id}`}
              className="flex items-center justify-between p-3 bg-secondary hover:bg-accent rounded-xl transition-colors group"
            >
              <div className="flex items-center gap-3">
                <Status status={getStatusType(device.status)} size="default" />
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">{getDisplayName(device)}</span>
                  <span className="text-xs text-muted-foreground">{device.host}</span>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {device.version && (
                  <span className="text-xs text-muted-foreground">v{device.version}</span>
                )}
                <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
