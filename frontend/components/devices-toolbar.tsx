"use client"

import { useState } from "react"
import { Search, RotateCw, Download, Upload, Plus, Building2, Columns3, Check, Shield } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { AddDeviceDialog } from "@/components/add-device-dialog"
import { useAuth } from "@/contexts/auth-context"
import { Site } from "@/lib/api"
import { roleFilterLabel } from "@/lib/device-roles"
import { ColumnId, COLUMN_DEFINITIONS } from "@/components/devices-table"

interface DevicesToolbarProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  statusFilter: string
  onStatusChange: (status: string) => void
  siteFilter: number | null
  onSiteChange: (siteId: number | null) => void
  sites: Site[]
  roleFilter: string
  onRoleChange: (role: string) => void
  roles: string[]
  selectedCount: number
  onBulkAction: (action: string) => void
  onDeviceAdded?: () => void
  visibleColumns: ColumnId[]
  onColumnsChange: (columns: ColumnId[]) => void
}

export function DevicesToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  siteFilter,
  onSiteChange,
  sites,
  roleFilter,
  onRoleChange,
  roles,
  selectedCount,
  onBulkAction,
  onDeviceAdded,
  visibleColumns,
  onColumnsChange,
}: DevicesToolbarProps) {
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const { canManageDevices } = useAuth()

  const toggleColumn = (columnId: ColumnId) => {
    if (visibleColumns.includes(columnId)) {
      // Don't allow removing all columns - keep at least one
      if (visibleColumns.length > 1) {
        onColumnsChange(visibleColumns.filter(c => c !== columnId))
      }
    } else {
      onColumnsChange([...visibleColumns, columnId])
    }
  }
  return (
    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 p-3 bg-card rounded-lg">
      {/* Search and Filters */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search devices..."
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="pl-10 pr-4 py-2 bg-secondary rounded-lg text-foreground text-sm w-64 focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
          />
        </div>

        {/* Status Filter */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              Status: {statusFilter === "all" ? "All" : statusFilter === "inactive" ? "Not in service" : statusFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onClick={() => onStatusChange("all")}>
              All
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onStatusChange("online")}>
              Online
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onStatusChange("offline")}>
              Offline
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onStatusChange("warning")}>
              Warning
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onStatusChange("inactive")} title="NetBox status other than active: planned, decommissioning, …">
              Not in service
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Site Filter */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline">
              <Building2 className="h-4 w-4 mr-1.5" />
              {siteFilter === null ? "All Sites" : sites.find(s => s.id === siteFilter)?.name || "Unknown"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onClick={() => onSiteChange(null)}>
              All Sites
            </DropdownMenuItem>
            {sites.map((site) => (
              <DropdownMenuItem key={site.id} onClick={() => onSiteChange(site.id)}>
                <span className="flex-1">{site.name}</span>
                <span className="text-muted-foreground text-xs ml-2">{site.device_count}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Role Filter */}
        {roles.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Shield className="h-4 w-4 mr-1.5" />
                {roleFilter === "all" ? "All Roles" : roleFilterLabel(roleFilter)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => onRoleChange("all")}>
                All Roles
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {roles.map((role) => (
                <DropdownMenuItem key={role} onClick={() => onRoleChange(role)}>
                  {roleFilterLabel(role)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        {/* Column Visibility */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon-sm">
              <Columns3 className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {COLUMN_DEFINITIONS.map((column) => (
              <DropdownMenuItem
                key={column.id}
                onClick={(e) => {
                  e.preventDefault()
                  toggleColumn(column.id)
                }}
              >
                <Check className={`h-4 w-4 ${visibleColumns.includes(column.id) ? "opacity-100" : "opacity-0"}`} />
                {column.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {selectedCount > 0 && canManageDevices && (
          <div className="flex items-center gap-2 mr-2">
            <span className="text-sm text-muted-foreground">{selectedCount} selected</span>
            <Button variant="outline" size="sm" onClick={() => onBulkAction("reboot")}>
              <RotateCw className="h-4 w-4 mr-1" />
              Reboot
            </Button>
            <Button variant="outline" size="sm" onClick={() => onBulkAction("backup")}>
              <Download className="h-4 w-4 mr-1" />
              Backup
            </Button>
            <Button variant="outline" size="sm" onClick={() => onBulkAction("update")}>
              <Upload className="h-4 w-4 mr-1" />
              Update
            </Button>
          </div>
        )}
        {canManageDevices && (
          <Button
            className="bg-foreground text-background hover:bg-foreground/90"
            onClick={() => setAddDialogOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1" />
            Add Device
          </Button>
        )}

        <AddDeviceDialog
          open={addDialogOpen}
          onOpenChange={setAddDialogOpen}
          onDeviceAdded={onDeviceAdded}
        />
      </div>
    </div>
  )
}
