"use client"

import { Cpu, HardDrive, Thermometer, Clock } from "lucide-react"

const healthMetrics = [
  { label: "Avg. CPU", value: "34%", icon: Cpu, color: "#4ADE80" },
  { label: "Avg. Memory", value: "52%", icon: HardDrive, color: "#00B4E6" },
  { label: "Avg. Temp", value: "45°C", icon: Thermometer, color: "#F59E0B" },
  { label: "Avg. Uptime", value: "47 days", icon: Clock, color: "#A78BFA" },
]

export function SystemHealth() {
  return (
    <div className="flex flex-col gap-4 p-6 bg-card rounded-2xl">
      <h2 className="text-lg font-semibold text-foreground">Fleet Health</h2>

      <div className="grid grid-cols-2 gap-4">
        {healthMetrics.map((metric) => (
          <div key={metric.label} className="flex items-center gap-3 p-3 bg-secondary rounded-xl">
            <metric.icon className="h-5 w-5" style={{ color: metric.color }} />
            <div className="flex flex-col">
              <span className="text-lg font-semibold text-foreground">{metric.value}</span>
              <span className="text-xs text-muted-foreground">{metric.label}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
