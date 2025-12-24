"use client"

import { ChevronLeft, MoreVertical, Settings, RefreshCw, Search } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Status } from "@/components/ui/status"
import { useAuth } from "@/contexts/auth-context"

interface DeviceHeaderProps {
  device: Device
  onEdit?: () => void
  onDelete?: () => void
  onRefresh?: () => void
  isRefreshing?: boolean
  onOpenCommandPalette?: () => void
}

export function DeviceHeader({ device, onEdit, onDelete, onRefresh, isRefreshing, onOpenCommandPalette }: DeviceHeaderProps) {
  const { canManageDevices } = useAuth()
  const statusType = device.status === "online" ? "online" : device.status === "offline" ? "offline" : "unknown"

  // Display name priority: identity > name > host
  const displayName = device.identity || device.name || device.host

  return (
    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 p-4 bg-card rounded-lg">
      <div className="flex items-center gap-4">
        <Link
          href="/"
          className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>

        <div className="flex flex-col">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">{displayName}</h1>
            <Status
              status={statusType}
              showLabel
              size="sm"
              pulse={statusType === "online"}
            />
          </div>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            <span className="text-sm text-muted-foreground">{device.board || "Unknown model"}</span>
            <span className="text-sm text-muted-foreground">|</span>
            <code className="text-sm text-foreground">{device.host}</code>
            {device.version && (
              <>
                <span className="text-sm text-muted-foreground">|</span>
                <span className="text-sm text-muted-foreground">ROS {device.version}</span>
              </>
            )}
            <span className="text-sm text-muted-foreground">|</span>
            <span className="text-sm text-muted-foreground">
              {device.last_seen
                ? `Last seen ${new Date(device.last_seen).toLocaleString()}`
                : "Never seen"}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {onOpenCommandPalette && (
          <Button
            variant="outline"
            size="sm"
            className="gap-2 px-3 bg-transparent text-muted-foreground hover:text-foreground"
            onClick={onOpenCommandPalette}
          >
            <Search className="h-4 w-4" />
            <span className="hidden sm:inline text-sm">Search</span>
            <kbd className="hidden sm:inline-flex pointer-events-none h-5 select-none items-center gap-1 rounded bg-muted/60 px-1.5 font-mono text-[10px] font-medium text-muted-foreground/70 border border-border/30">
              ⌘K
            </kbd>
          </Button>
        )}
        {onRefresh && (
          <Button variant="outline" size="sm" className="px-2 bg-transparent" onClick={onRefresh} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
          </Button>
        )}
        {canManageDevices && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="px-2 bg-transparent">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                className="cursor-pointer"
                onClick={onEdit}
              >
                <Settings className="h-4 w-4 mr-2" />
                Edit Device
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive cursor-pointer"
                onClick={onDelete}
              >
                Remove Device
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  )
}
