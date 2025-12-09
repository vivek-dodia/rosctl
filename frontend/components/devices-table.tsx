"use client"

import { ChevronsUpDown, Wifi, WifiOff, HelpCircle, ChevronRight } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"

interface DevicesTableProps {
  devices: Device[]
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
}

const statusConfig = {
  online: { icon: Wifi, color: "text-[#4ADE80]", bg: "bg-[#4ADE80]/10" },
  offline: { icon: WifiOff, color: "text-[#EF4444]", bg: "bg-[#EF4444]/10" },
  unknown: { icon: HelpCircle, color: "text-[#6B7280]", bg: "bg-[#6B7280]/10" },
}

export function DevicesTable({ devices, selectedDevices, onSelectionChange }: DevicesTableProps) {
  const allSelected = devices.length > 0 && selectedDevices.length === devices.length

  const toggleAll = () => {
    if (allSelected) {
      onSelectionChange([])
    } else {
      onSelectionChange(devices.map((d) => d.id))
    }
  }

  const toggleOne = (id: number) => {
    if (selectedDevices.includes(id)) {
      onSelectionChange(selectedDevices.filter((i) => i !== id))
    } else {
      onSelectionChange([...selectedDevices, id])
    }
  }

  // Helper to get display name (identity > name > host)
  const getDisplayName = (device: Device) => {
    return device.identity || device.name || device.host
  }

  return (
    <div className="bg-card rounded-2xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left w-12">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="rounded border-border bg-secondary text-[#00B4E6] focus:ring-[#00B4E6]"
                />
              </th>
              <th className="p-4 text-left font-medium">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Status
                  <ChevronsUpDown className="h-4 w-4" />
                </div>
              </th>
              <th className="p-4 text-left font-medium">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Name
                  <ChevronsUpDown className="h-4 w-4" />
                </div>
              </th>
              <th className="p-4 text-left font-medium">Model</th>
              <th className="p-4 text-left font-medium">IP Address</th>
              <th className="p-4 text-left font-medium">ROS Version</th>
              <th className="p-4 text-left font-medium">Last Seen</th>
              <th className="p-4 text-left font-medium">Group</th>
              <th className="p-4 text-left font-medium">Tags</th>
              <th className="p-4 w-12"></th>
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const status = statusConfig[device.status] || statusConfig.unknown
              const StatusIcon = status.icon
              const isSelected = selectedDevices.includes(device.id)

              return (
                <tr
                  key={device.id}
                  className={`border-b border-border last:border-0 transition-colors ${
                    isSelected ? "bg-[#00B4E6]/5" : "hover:bg-secondary"
                  }`}
                >
                  <td className="p-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleOne(device.id)}
                      className="rounded border-border bg-secondary text-[#00B4E6] focus:ring-[#00B4E6]"
                    />
                  </td>
                  <td className="p-4">
                    <div className={`inline-flex items-center gap-2 px-2 py-1 rounded-lg ${status.bg}`}>
                      <StatusIcon className={`h-4 w-4 ${status.color}`} />
                      <span className={`text-sm capitalize ${status.color}`}>{device.status}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <span className="font-medium text-foreground">{getDisplayName(device)}</span>
                  </td>
                  <td className="p-4">
                    <span className="text-sm text-muted-foreground">{device.board || "-"}</span>
                  </td>
                  <td className="p-4">
                    <code className="text-sm text-[#00B4E6] bg-[#00B4E6]/10 px-2 py-0.5 rounded">
                      {device.host}
                    </code>
                  </td>
                  <td className="p-4">
                    <span className="text-sm text-muted-foreground">{device.version || "-"}</span>
                  </td>
                  <td className="p-4">
                    <span className="text-sm text-muted-foreground">
                      {device.last_seen
                        ? new Date(device.last_seen).toLocaleString()
                        : "Never"}
                    </span>
                  </td>
                  <td className="p-4">
                    {device.group ? (
                      <span className="text-xs px-2 py-0.5 bg-[#00B4E6]/10 text-[#00B4E6] rounded-full">
                        {device.group}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="p-4">
                    <div className="flex flex-wrap gap-1">
                      {device.tags && device.tags.length > 0 ? (
                        <>
                          {device.tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="text-xs px-2 py-0.5 bg-secondary text-muted-foreground rounded-full"
                            >
                              {tag}
                            </span>
                          ))}
                          {device.tags.length > 2 && (
                            <span className="text-xs px-2 py-0.5 bg-secondary text-muted-foreground rounded-full">
                              +{device.tags.length - 2}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </div>
                  </td>
                  <td className="p-4">
                    <Link
                      href={`/devices/${device.id}`}
                      className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors inline-block"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
