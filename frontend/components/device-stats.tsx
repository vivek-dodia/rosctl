"use client"

import { Server, Clock, Tag, FolderOpen } from "lucide-react"
import type { Device } from "@/lib/api"

interface DeviceStatsProps {
  device: Device
}

export function DeviceStats({ device }: DeviceStatsProps) {
  const stats = [
    {
      icon: Server,
      label: "Architecture",
      value: device.architecture || "-",
      color: "currentColor",
    },
    {
      icon: Clock,
      label: "Last Seen",
      value: device.last_seen
        ? new Date(device.last_seen).toLocaleString()
        : "Never",
      color: "#A78BFA",
    },
    {
      icon: FolderOpen,
      label: "Group",
      value: device.group || "None",
      color: "#F59E0B",
    },
    {
      icon: Tag,
      label: "Tags",
      value: device.tags?.length ? device.tags.join(", ") : "None",
      color: "#4ADE80",
    },
  ]

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat) => (
        <div key={stat.label} className="flex items-center gap-2 p-3 bg-card rounded-lg">
          <stat.icon className="h-5 w-5" style={{ color: stat.color }} />
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-semibold text-foreground truncate">{stat.value}</span>
            <span className="text-xs text-muted-foreground">{stat.label}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
