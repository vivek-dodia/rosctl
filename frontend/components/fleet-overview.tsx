"use client"

import { Server, Wifi, AlertTriangle, Activity } from "lucide-react"

const stats = [
  {
    label: "Total Devices",
    value: "24",
    icon: Server,
    color: "text-foreground",
    bgColor: "bg-secondary",
  },
  {
    label: "Online",
    value: "21",
    icon: Wifi,
    color: "text-[#4ADE80]",
    bgColor: "bg-[#4ADE80]/10",
  },
  {
    label: "Offline",
    value: "2",
    icon: AlertTriangle,
    color: "text-[#EF4444]",
    bgColor: "bg-[#EF4444]/10",
  },
  {
    label: "Alerts",
    value: "5",
    icon: Activity,
    color: "text-[#F59E0B]",
    bgColor: "bg-[#F59E0B]/10",
  },
]

export function FleetOverview() {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {stats.map((stat) => (
        <div key={stat.label} className="flex items-center gap-4 p-5 bg-card rounded-2xl">
          <div className={`p-3 rounded-xl ${stat.bgColor}`}>
            <stat.icon className={`h-6 w-6 ${stat.color}`} />
          </div>
          <div className="flex flex-col">
            <span className="text-2xl font-bold text-foreground">{stat.value}</span>
            <span className="text-sm text-muted-foreground">{stat.label}</span>
          </div>
        </div>
      ))}
    </div>
  )
}
