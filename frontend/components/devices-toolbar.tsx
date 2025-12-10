"use client"

import { useState } from "react"
import { Search, RotateCw, Download, Upload, Plus } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { AddDeviceDialog } from "@/components/add-device-dialog"
import { useAuth } from "@/contexts/auth-context"

interface DevicesToolbarProps {
  searchQuery: string
  onSearchChange: (query: string) => void
  statusFilter: string
  onStatusChange: (status: string) => void
  groupFilter: string
  onGroupChange: (group: string) => void
  groups: string[]
  selectedCount: number
  onBulkAction: (action: string) => void
  onDeviceAdded?: () => void
}

export function DevicesToolbar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusChange,
  groupFilter,
  onGroupChange,
  groups,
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
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
            >
              Status: {statusFilter === "all" ? "All" : statusFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="bg-[#0D0D0D] border-[#333]">
            <DropdownMenuItem
              onClick={() => onStatusChange("all")}
              className="text-white focus:bg-[#1A1A1A] focus:text-white"
            >
              All
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("online")}
              className="text-[#4ADE80] focus:bg-[#1A1A1A] focus:text-[#4ADE80]"
            >
              Online
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("offline")}
              className="text-[#EF4444] focus:bg-[#1A1A1A] focus:text-[#EF4444]"
            >
              Offline
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => onStatusChange("warning")}
              className="text-[#F59E0B] focus:bg-[#1A1A1A] focus:text-[#F59E0B]"
            >
              Warning
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Group Filter */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
            >
              Group: {groupFilter === "all" ? "All" : groupFilter}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="bg-[#0D0D0D] border-[#333]">
            <DropdownMenuItem
              onClick={() => onGroupChange("all")}
              className="text-white focus:bg-[#1A1A1A] focus:text-white"
            >
              All Groups
            </DropdownMenuItem>
            {groups.map((group) => (
              <DropdownMenuItem
                key={group}
                onClick={() => onGroupChange(group)}
                className="text-white focus:bg-[#1A1A1A] focus:text-white"
              >
                {group}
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
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
            >
              <RotateCw className="h-4 w-4 mr-1" />
              Reboot
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onBulkAction("backup")}
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
            >
              <Download className="h-4 w-4 mr-1" />
              Backup
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onBulkAction("update")}
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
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
