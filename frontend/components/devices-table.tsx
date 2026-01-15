"use client"

import { ChevronsUpDown, ChevronRight } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"
import { Status } from "@/components/ui/status"

interface DevicesTableProps {
  devices: Device[]
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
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
    <div className="bg-card rounded-lg overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full table-fixed">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="px-3 py-2 text-left w-[40px]">
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                  className="rounded border-border bg-secondary text-foreground focus:ring-foreground"
                />
              </th>
              <th className="px-3 py-2 text-left font-medium w-[90px]">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Status
                  <ChevronsUpDown className="h-3 w-3" />
                </div>
              </th>
              <th className="px-3 py-2 text-left font-medium w-[15%]">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Name
                  <ChevronsUpDown className="h-3 w-3" />
                </div>
              </th>
              <th className="px-3 py-2 text-left font-medium w-[12%]">Model</th>
              <th className="px-3 py-2 text-left font-medium w-[12%]">IP / Serial</th>
              <th className="px-3 py-2 text-left font-medium w-[10%]">ROS Version</th>
              <th className="px-3 py-2 text-left font-medium w-[15%]">Last Seen</th>
              <th className="px-3 py-2 text-left font-medium w-[8%]">Site</th>
              <th className="px-3 py-2 text-left font-medium w-[10%]">Tags</th>
              <th className="px-3 py-2 w-[40px]"></th>
            </tr>
          </thead>
          <tbody>
            {devices.map((device) => {
              const isSelected = selectedDevices.includes(device.id)
              const statusType = device.status === "online" ? "online" : device.status === "offline" ? "offline" : "unknown"

              return (
                <tr
                  key={device.id}
                  className={`border-b border-border last:border-0 transition-colors ${
                    isSelected ? "bg-foreground/5" : "hover:bg-secondary"
                  }`}
                >
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleOne(device.id)}
                      className="rounded border-border bg-secondary text-foreground focus:ring-foreground"
                    />
                  </td>
                  <td className="px-3 py-2">
                    <Status
                      status={statusType}
                      showLabel
                    />
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">{getDisplayName(device)}</span>
                      {device.connection_mode === "agent" ? (
                        device.agent_metrics?.connection_type === "websocket" ? (
                          <span className="text-[10px] px-1.5 py-0.5 bg-secondary text-muted-foreground rounded-full" title="Connected via Container Agent">
                            Container
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 bg-secondary text-muted-foreground rounded-full" title="Connected via MQTT Agent">
                            MQTT
                          </span>
                        )
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 bg-secondary text-muted-foreground rounded-full" title="Connected via Direct API">
                          API
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-sm text-muted-foreground truncate block" title={device.board || undefined}>
                      {device.board || "-"}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {device.connection_mode === "agent" ? (
                      <span className="text-sm text-muted-foreground italic">
                        {device.serial || "Agent"}
                      </span>
                    ) : (
                      <code className="text-sm text-foreground bg-foreground/10 px-1.5 py-0.5 rounded">
                        {device.host}
                      </code>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-sm text-muted-foreground">{device.version || "-"}</span>
                  </td>
                  <td className="px-3 py-2">
                    <span className="text-sm text-muted-foreground">
                      {device.last_seen
                        ? new Date(device.last_seen).toLocaleString()
                        : "Never"}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {device.site_name ? (
                      <span className="text-xs px-1.5 py-0.5 bg-foreground/10 text-foreground rounded-full">
                        {device.site_name}
                      </span>
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {device.tags && device.tags.length > 0 ? (
                        <>
                          {device.tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="text-xs px-1.5 py-0.5 bg-secondary text-muted-foreground rounded-full"
                            >
                              {tag}
                            </span>
                          ))}
                          {device.tags.length > 2 && (
                            <span className="text-xs px-1.5 py-0.5 bg-secondary text-muted-foreground rounded-full">
                              +{device.tags.length - 2}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <Link
                      href={`/devices/${device.id}`}
                      className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-md transition-colors inline-block"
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
