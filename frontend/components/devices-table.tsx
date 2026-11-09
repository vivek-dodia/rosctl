"use client"

import { roleLabel } from "@/lib/device-roles"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, ChevronLeft } from "lucide-react"
import Link from "next/link"
import type { Device, DeviceSortKey } from "@/lib/api"
import { Status } from "@/components/ui/status"
import { Checkbox } from "@/components/ui/checkbox"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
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

export const PAGE_SIZES = [25, 50, 100, 200] as const
export const DEFAULT_PAGE_SIZE = 50

// Which server sort key each sortable column maps to
const SORT_FOR_COLUMN: Partial<Record<ColumnId, DeviceSortKey>> = {
  status: "status",
  name: "name",
  model: "board",
  role: "role",
  ip: "host",
  version: "version",
  lastSeen: "last_seen",
  site: "site",
  location: "location",
}

// Defined at module level (not inside the table's render) so React keeps the header DOM stable
function SortableHead({ column, label, sortKey, sortDir, onSort }: {
  column: ColumnId; label: string; sortKey: DeviceSortKey; sortDir: "asc" | "desc"; onSort: (key: DeviceSortKey) => void
}) {
  const key = SORT_FOR_COLUMN[column]
  if (!key) return <TableHead>{label}</TableHead>
  const active = sortKey === key
  const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead>
      <button
        type="button"
        onClick={() => onSort(key)}
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
        className={cn("inline-flex items-center gap-1 hover:text-foreground transition-colors select-none", active ? "text-foreground" : "text-muted-foreground")}
        title={`Sort by ${label.toLowerCase()}`}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5", !active && "opacity-50")} />
      </button>
    </TableHead>
  )
}

interface DevicesTableProps {
  devices: Device[]              // the current page, already sorted by the server
  total: number                  // across all pages
  page: number                   // zero-based
  pageSize: number
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  sortKey: DeviceSortKey
  sortDir: "asc" | "desc"
  onSortChange: (key: DeviceSortKey, dir: "asc" | "desc") => void
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
  visibleColumns: ColumnId[]
}

/**
 * Device list page. Paging and sorting are server-side (the fleet can be hundreds of devices);
 * this component only renders one page and reports page / sort changes upward.
 */
export function DevicesTable({
  devices, total, page, pageSize, onPageChange, onPageSizeChange, sortKey, sortDir, onSortChange,
  selectedDevices, onSelectionChange, visibleColumns,
}: DevicesTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(page, totalPages - 1)

  const allPageSelected = devices.length > 0 && devices.every(d => selectedDevices.includes(d.id))

  const toggleAll = () => {
    if (allPageSelected) {
      const pageIds = new Set(devices.map(d => d.id))
      onSelectionChange(selectedDevices.filter(id => !pageIds.has(id)))
    } else {
      const existing = new Set(selectedDevices)
      onSelectionChange([...selectedDevices, ...devices.filter(d => !existing.has(d.id)).map(d => d.id)])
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
  const getDisplayName = (device: Device) => device.identity || device.name || device.host

  const isVisible = (columnId: ColumnId) => visibleColumns.includes(columnId)

  const handleSort = (key: DeviceSortKey) => {
    if (key === sortKey) onSortChange(key, sortDir === "asc" ? "desc" : "asc")
    else onSortChange(key, key === "last_seen" || key === "created_at" ? "desc" : "asc")
  }

  const head = (column: ColumnId, label: string) => (
    <SortableHead column={column} label={label} sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
  )

  // Skip pagination bar when everything fits on one page of the smallest size
  const showPagination = total > PAGE_SIZES[0]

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
            {isVisible("status") && head("status", "Status")}
            {isVisible("name") && head("name", "Name")}
            {isVisible("model") && head("model", "Model")}
            {isVisible("role") && head("role", "Role")}
            {isVisible("ip") && head("ip", "IP / Serial")}
            {isVisible("version") && head("version", "ROS Version")}
            {isVisible("lastSeen") && head("lastSeen", "Last Seen")}
            {isVisible("site") && head("site", "Site")}
            {isVisible("location") && head("location", "Location")}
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
                      {device.netbox_status && device.netbox_status !== "active" && (
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded-full bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 capitalize"
                          title={`NetBox status: ${device.netbox_status}`}
                        >
                          {device.netbox_status}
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

      {/* Pagination (server-side) */}
      {showPagination && (
        <div className="flex items-center justify-between px-4 py-3 border-t border-border/40">
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">
              Showing {total === 0 ? 0 : currentPage * pageSize + 1} - {Math.min((currentPage + 1) * pageSize, total)} of {total.toLocaleString()}
            </p>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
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
              onClick={() => onPageChange(currentPage - 1)}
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
              onClick={() => onPageChange(currentPage + 1)}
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
