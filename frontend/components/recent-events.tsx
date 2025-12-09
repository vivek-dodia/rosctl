"use client"

import { AlertTriangle, CheckCircle, Info, XCircle } from "lucide-react"

const events = [
  { id: 1, type: "warning", device: "RB4011-HQ", message: "High CPU usage (85%)", time: "2 min ago" },
  { id: 2, type: "success", device: "hAP-ac3-Branch1", message: "Firmware updated to 7.14.2", time: "15 min ago" },
  { id: 3, type: "error", device: "CCR2004-DC", message: "Device unreachable", time: "32 min ago" },
  { id: 4, type: "info", device: "RB5009-Office", message: "New DHCP lease assigned", time: "1 hour ago" },
  { id: 5, type: "warning", device: "CRS326-Switch1", message: "Port 12 link down", time: "2 hours ago" },
]

const iconMap = {
  warning: AlertTriangle,
  success: CheckCircle,
  error: XCircle,
  info: Info,
}

const colorMap = {
  warning: "text-[#F59E0B] bg-[#F59E0B]/10",
  success: "text-[#4ADE80] bg-[#4ADE80]/10",
  error: "text-[#EF4444] bg-[#EF4444]/10",
  info: "text-[#00B4E6] bg-[#00B4E6]/10",
}

export function RecentEvents() {
  return (
    <div className="flex flex-col gap-4 p-6 bg-card rounded-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Recent Events</h2>
        <button className="text-sm text-[#00B4E6] hover:underline">View All</button>
      </div>

      <div className="flex flex-col gap-3">
        {events.map((event) => {
          const Icon = iconMap[event.type as keyof typeof iconMap]
          const colors = colorMap[event.type as keyof typeof colorMap]

          return (
            <div key={event.id} className="flex items-start gap-3 p-3 bg-secondary rounded-xl">
              <div className={`p-2 rounded-lg ${colors.split(" ")[1]}`}>
                <Icon className={`h-4 w-4 ${colors.split(" ")[0]}`} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{event.device}</span>
                  <span className="text-xs text-muted-foreground">{event.time}</span>
                </div>
                <p className="text-sm text-muted-foreground truncate">{event.message}</p>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
