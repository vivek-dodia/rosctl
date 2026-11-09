"use client"

import { useState, useMemo } from "react"
import { roleLabel } from "@/lib/device-roles"
import { ChevronRight, ChevronLeft } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"
import { Status } from "@/components/ui/status"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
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

const PAGE_SIZES = [25, 50, 100] as const
const DEFAULT_PAGE_SIZE = 50

interface DevicesTableProps {
  devices: Device[]
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
  visibleColumns: ColumnId[]
}

export function DevicesTable({ devices, selectedDevices, onSelectionChange, visibleColumns }: DevicesTableProps) {
  const [page, setPage] = useState(0)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)

  // Reset to first page when devices list changes (e.g. filter applied)
  const deviceCount = devices.length
  const totalPages = Math.max(1, Math.ceil(deviceCount / pageSize))

  // Clamp page if devices shrink (e.g. after filter)
  const currentPage = Math.min(page, totalPages - 1)
  if (currentPage !== page) setPage(currentPage)

  const pagedDevices = useMemo(
    () => devices.slice(currentPage * pageSize, (currentPage + 1) * pageSize),
    [devices, currentPage, pageSize]
  )

  const allPageSelected = pagedDevices.length > 0 && pagedDevices.every(d => selectedDevices.includes(d.id))

  const toggleAll = () => {
    if (allPageSelected) {
      // Deselect only visible page devices
      const pageIds = new Set(pagedDevices.map(d => d.id))
      onSelectionChange(selectedDevices.filter(id => !pageIds.has(id)))
    } else {
      // Add visible page devices to selection
      const existing = new Set(selectedDevices)
      const merged = [...selectedDevices, ...pagedDevices.filter(d => !existing.has(d.id)).map(d => d.id)]
      onSelectionChange(merged)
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

  // Skip pagination bar when everything fits on one page
  const showPagination = deviceCount > PAGE_SIZES[0]

  return (
    <div className="rounded-lg border border-border/40 bg-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[40px]">
              <Checkbox
                checked={allPageSelected}
                onCheckedChange={toggleAll}
                aria-label="Select all on this page"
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
          {pagedDevices.map((device) => {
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
                    {roleLabel(device) ? (
                      <span className="text-xs px-1.5 py-0.5 bg-muted text-foreground rounded-full">
                        {roleLabel(device)}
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

      {/* Pagination */}
      {showPagination && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              Showing {currentPage * pageSize + 1} - {Math.min((currentPage + 1) * pageSize, deviceCount)} of {deviceCount}
            </p>
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(0) }}
              className="bg-transparent border border-border rounded px-1.5 py-1 text-sm text-muted-foreground"
            >
              {PAGE_SIZES.map(size => (
                <option key={size} value={size}>{size} / page</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(p => p - 1)}
              disabled={currentPage === 0}
            >
              <ChevronLeft className="h-4 w-4" />
              Prev
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {currentPage + 1} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage(p => p + 1)}
              disabled={currentPage >= totalPages - 1}
            >
              Next
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
