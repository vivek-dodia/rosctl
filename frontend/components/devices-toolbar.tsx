"use client"

import { useState } from "react"
import { Search, RotateCw, Download, Upload, Plus, Building2 } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { AddDeviceDialog } from "@/components/add-device-dialog"
import { useAuth } from "@/contexts/auth-context"
import { Site } from "@/lib/api"

interface DevicesToolbarProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  statusFilter: string
  onStatusChange: (status: string) => void
  siteFilter: number | null
  onSiteChange: (siteId: number | null) => void
  sites: Site[]
  selectedCount: number
  onBulkAction: (action: string) => void
  onDeviceAdded?: () => void
}

export function DevicesToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  siteFilter,
  onSiteChange,
  sites,
  selectedCount,
  onBulkAction,
  onDeviceAdded,
}: DevicesToolbarProps) {
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const { canManageDevices } = useAuth()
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
            className="pl-10 pr-4 py-2 bg-secondary border border-border rounded-lg text-foreground text-sm w-64 focus:outline-none focus:border-foreground transition-colors"
          />
        </div>

        {/* Status Filter */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="bg-secondary border-border text-foreground hover:bg-secondary/80"
            >
              Status: {statusFilter === "all" ? "All" : statusFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="bg-popover border-border">
            <DropdownMenuItem
              onClick={() => onStatusChange("all")}
              className="text-foreground focus:bg-accent focus:text-accent-foreground"
            >
              All
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("online")}
              className="text-green-500 focus:bg-accent focus:text-green-500"
            >
              Online
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("offline")}
              className="text-red-500 focus:bg-accent focus:text-red-500"
            >
              Offline
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("warning")}
              className="text-yellow-500 focus:bg-accent focus:text-yellow-500"
            >
              Warning
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Site Filter */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="bg-secondary border-border text-foreground hover:bg-secondary/80"
            >
              <Building2 className="h-4 w-4 mr-1.5" />
              {siteFilter === null ? "All Sites" : sites.find(s => s.id === siteFilter)?.name || "Unknown"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="bg-popover border-border">
            <DropdownMenuItem
              onClick={() => onSiteChange(null)}
              className="text-foreground focus:bg-accent focus:text-accent-foreground"
            >
              All Sites
            </DropdownMenuItem>
            {sites.map((site) => (
              <DropdownMenuItem
                key={site.id}
                onClick={() => onSiteChange(site.id)}
                className="text-foreground focus:bg-accent focus:text-accent-foreground"
              >
                <span className="flex-1">{site.name}</span>
                <span className="text-muted-foreground text-xs ml-2">{site.device_count}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        {selectedCount > 0 && canManageDevices && (
          <div className="flex items-center gap-2 mr-2">
            <span className="text-sm text-foreground">{selectedCount} selected</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onBulkAction("reboot")}
              className="bg-secondary border-border text-foreground hover:bg-secondary/80"
            >
              <RotateCw className="h-4 w-4 mr-1" />
              Reboot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onBulkAction("backup")}
              className="bg-secondary border-border text-foreground hover:bg-secondary/80"
            >
              <Download className="h-4 w-4 mr-1" />
              Backup
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onBulkAction("update")}
              className="bg-secondary border-border text-foreground hover:bg-secondary/80"
            >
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
