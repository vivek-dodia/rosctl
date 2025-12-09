"use client"

import { useEffect, useState } from "react"
import { Server, Wifi, WifiOff, AlertTriangle, Loader2 } from "lucide-react"
import { api, Device } from "@/lib/api"

interface FleetStats {
  total: number
  online: number
  offline: number
  unknown: number
}

export function FleetOverview() {
  const [stats, setStats] = useState<FleetStats>({ total: 0, online: 0, offline: 0, unknown: 0 })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const result = await api.getDevices()
        const devices = result.devices

        setStats({
          total: devices.length,
          online: devices.filter(d => d.status === "online").length,
          offline: devices.filter(d => d.status === "offline").length,
          unknown: devices.filter(d => d.status === "unknown").length,
        })
      } catch (err) {
        console.error("Failed to fetch fleet stats:", err)
      } finally {
        setLoading(false)
      }
    }

    fetchStats()
  }, [])

  const statItems = [
    {
      label: "Total Devices",
      value: stats.total,
      icon: Server,
      color: "text-foreground",
      bgColor: "bg-secondary",
    },
    {
      label: "Online",
      value: stats.online,
      icon: Wifi,
      color: "text-[#4ADE80]",
      bgColor: "bg-[#4ADE80]/10",
    },
    {
      label: "Offline",
      value: stats.offline,
      icon: WifiOff,
      color: "text-[#EF4444]",
      bgColor: "bg-[#EF4444]/10",
    },
    {
      label: "Unknown",
      value: stats.unknown,
      icon: AlertTriangle,
      color: "text-[#F59E0B]",
      bgColor: "bg-[#F59E0B]/10",
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {statItems.map((stat) => (
        <div key={stat.label} className="flex items-center gap-3 p-4 bg-card rounded-lg">
          <div className={`p-2 rounded-lg ${stat.bgColor}`}>
            <stat.icon className={`h-5 w-5 ${stat.color}`} />
          </div>
          <div className="flex flex-col">
            {loading ? (
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            ) : (
              <span className="text-2xl font-semibold tracking-tight text-foreground">{stat.value}</span>
            )}
            <span className="text-sm font-medium text-muted-foreground">{stat.label}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
