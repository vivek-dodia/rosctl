"use client"

import { ChevronRight } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"
import { Status } from "@/components/ui/status"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"

// Column definitions for the devices table
export type ColumnId = "status" | "name" | "model" | "role" | "ip" | "version" | "lastSeen" | "site" | "location" | "tags"

export const COLUMN_DEFINITIONS: { id: ColumnId; label: string }[] = [
  { id: "status", label: "Status" },
  { id: "name", label: "Name" },
  { id: "model", label: "Model" },
  { id: "role", label: "Role" },
  { id: "ip", label: "IP / Serial" },
  { id: "version", label: "ROS Version" },
  { id: "lastSeen", label: "Last Seen" },
  { id: "site", label: "Site" },
  { id: "location", label: "Location" },
  { id: "tags", label: "Tags" },
]

export const DEFAULT_VISIBLE_COLUMNS: ColumnId[] = ["status", "name", "model", "role", "ip", "version", "lastSeen", "site", "location"]

interface DevicesTableProps {
  devices: Device[]
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
  visibleColumns: ColumnId[]
}

export function DevicesTable({ devices, selectedDevices, onSelectionChange, visibleColumns }: DevicesTableProps) {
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

  // Helper to check if column is visible
  const isVisible = (columnId: ColumnId) => visibleColumns.includes(columnId)

  return (
    <div className="rounded-lg border border-border/40 bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[40px]">
              <Checkbox
                checked={allSelected}
                onCheckedChange={toggleAll}
                aria-label="Select all"
              />
            </TableHead>
            {isVisible("status") && <TableHead>Status</TableHead>}
            {isVisible("name") && <TableHead>Name</TableHead>}
            {isVisible("model") && <TableHead>Model</TableHead>}
            {isVisible("role") && <TableHead>Role</TableHead>}
            {isVisible("ip") && <TableHead>IP / Serial</TableHead>}
            {isVisible("version") && <TableHead>ROS Version</TableHead>}
            {isVisible("lastSeen") && <TableHead>Last Seen</TableHead>}
            {isVisible("site") && <TableHead>Site</TableHead>}
            {isVisible("location") && <TableHead>Location</TableHead>}
            {isVisible("tags") && <TableHead>Tags</TableHead>}
            <TableHead className="w-[40px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {devices.map((device) => {
            const isSelected = selectedDevices.includes(device.id)
            const statusType = device.status === "online" ? "online" : device.status === "offline" ? "offline" : "unknown"

            return (
              <TableRow
                key={device.id}
                data-state={isSelected ? "selected" : undefined}
              >
                <TableCell>
                  <Checkbox
                    checked={isSelected}
                    onCheckedChange={() => toggleOne(device.id)}
                    aria-label={`Select ${getDisplayName(device)}`}
                  />
                </TableCell>
                {isVisible("status") && (
                  <TableCell>
                    <Status status={statusType} showLabel />
                  </TableCell>
                )}
                {isVisible("name") && (
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{getDisplayName(device)}</span>
                      {device.connection_mode === "agent" ? (
                        device.agent_metrics?.connection_type === "websocket" ? (
                          <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full" title="Connected via Container Agent">
                            Container
                          </span>
                        ) : (
                          <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full" title="Connected via MQTT Agent">
                            MQTT
                          </span>
                        )
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full" title="Connected via Direct API">
                          API
                        </span>
                      )}
                    </div>
                  </TableCell>
                )}
                {isVisible("model") && (
                  <TableCell className="text-muted-foreground">
                    {device.board || "-"}
                  </TableCell>
                )}
                {isVisible("role") && (
                  <TableCell>
                    {device.device_role ? (
                      <span className="text-xs px-1.5 py-0.5 bg-muted text-foreground rounded-full capitalize">
                        {device.device_role}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                {isVisible("ip") && (
                  <TableCell>
                    {device.connection_mode === "agent" ? (
                      <span className="text-muted-foreground italic">
                        {device.serial || "Agent"}
                      </span>
                    ) : (
                      <code className="bg-muted px-1.5 py-0.5 rounded text-sm">
                        {device.host}
                      </code>
                    )}
                  </TableCell>
                )}
                {isVisible("version") && (
                  <TableCell className="text-muted-foreground">
                    {device.version || "-"}
                  </TableCell>
                )}
                {isVisible("lastSeen") && (
                  <TableCell className="text-muted-foreground">
                    {device.last_seen
                      ? new Date(device.last_seen).toLocaleString()
                      : "Never"}
                  </TableCell>
                )}
                {isVisible("site") && (
                  <TableCell>
                    {device.site_name ? (
                      <span className="text-xs px-1.5 py-0.5 bg-muted text-foreground rounded-full">
                        {device.site_name}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                )}
                {isVisible("location") && (
                  <TableCell className="text-muted-foreground">
                    {device.location || "-"}
                  </TableCell>
                )}
                {isVisible("tags") && (
                  <TableCell>
                    <div className="flex gap-1">
                      {device.tags && device.tags.length > 0 ? (
                        <>
                          {device.tags.slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="text-xs px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full"
                            >
                              {tag}
                            </span>
                          ))}
                          {device.tags.length > 2 && (
                            <span className="text-xs px-1.5 py-0.5 bg-muted text-muted-foreground rounded-full">
                              +{device.tags.length - 2}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </div>
                  </TableCell>
                )}
                <TableCell>
                  <Link
                    href={`/devices/${device.id}`}
                    className="p-1 text-muted-foreground hover:text-foreground rounded-md transition-colors inline-flex"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
