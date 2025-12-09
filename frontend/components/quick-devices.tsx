"use client"

import { Wifi, WifiOff, ChevronRight } from "lucide-react"
import Link from "next/link"

const devices = [
  { id: "1", name: "RB4011-HQ", model: "RB4011iGS+", ip: "192.168.88.1", status: "online", cpu: 23 },
  { id: "2", name: "hAP-ac3-Branch1", model: "hAP ac³", ip: "192.168.1.1", status: "online", cpu: 45 },
  { id: "3", name: "CCR2004-DC", model: "CCR2004-1G-12S+2XS", ip: "10.0.0.1", status: "offline", cpu: 0 },
  { id: "4", name: "RB5009-Office", model: "RB5009UG+S+", ip: "192.168.2.1", status: "online", cpu: 12 },
]

export function QuickDevices() {
  return (
    <div className="flex flex-col gap-4 p-6 bg-card rounded-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Quick Access</h2>
        <Link href="/devices" className="text-sm text-[#00B4E6] hover:underline flex items-center gap-1">
          View All <ChevronRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="flex flex-col gap-2">
        {devices.map((device) => (
          <Link
            key={device.id}
            href={`/devices/${device.id}`}
            className="flex items-center justify-between p-3 bg-secondary hover:bg-accent rounded-xl transition-colors group"
          >
            <div className="flex items-center gap-3">
              {device.status === "online" ? (
                <Wifi className="h-5 w-5 text-[#4ADE80]" />
              ) : (
                <WifiOff className="h-5 w-5 text-[#EF4444]" />
              )}
              <div className="flex flex-col">
                <span className="text-sm font-medium text-foreground">{device.name}</span>
                <span className="text-xs text-muted-foreground">{device.ip}</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {device.status === "online" && <span className="text-xs text-muted-foreground">CPU: {device.cpu}%</span>}
              <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-foreground transition-colors" />
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
