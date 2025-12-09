"use client"

import { useEffect, useState } from "react"
import { Cpu, HardDrive, Server, Clock, Loader2 } from "lucide-react"
import { api, Device } from "@/lib/api"

interface HealthData {
  totalDevices: number
  onlineDevices: number
  groups: number
  lastUpdated: string
}

export function SystemHealth() {
  const [health, setHealth] = useState<HealthData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchHealth = async () => {
      try {
        const result = await api.getDevices()
        const devices = result.devices
        const groups = new Set(devices.map(d => d.group).filter(Boolean))

        setHealth({
          totalDevices: devices.length,
          onlineDevices: devices.filter(d => d.status === "online").length,
          groups: groups.size,
          lastUpdated: new Date().toLocaleTimeString(),
        })
      } catch (err) {
        console.error("Failed to fetch health data:", err)
      } finally {
        setLoading(false)
      }
    }

    fetchHealth()
  }, [])

  const healthMetrics = health ? [
    { label: "Total Devices", value: health.totalDevices.toString(), icon: Server, color: "currentColor" },
    { label: "Online Now", value: health.onlineDevices.toString(), icon: Cpu, color: "#4ADE80" },
    { label: "Groups", value: health.groups.toString(), icon: HardDrive, color: "#F59E0B" },
    { label: "Last Check", value: health.lastUpdated, icon: Clock, color: "#A78BFA" },
  ] : []

  return (
    <div className="flex flex-col gap-3 p-4 bg-card rounded-lg">
      <h2 className="text-lg font-semibold tracking-tight text-foreground">Fleet Status</h2>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          {healthMetrics.map((metric) => (
            <div key={metric.label} className="flex items-center gap-3 p-3 bg-secondary rounded-xl">
              <metric.icon className="h-5 w-5" style={{ color: metric.color }} />
              <div className="flex flex-col">
                <span className="text-lg font-semibold tracking-tight text-foreground">{metric.value}</span>
                <span className="text-xs font-medium text-muted-foreground">{metric.label}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
