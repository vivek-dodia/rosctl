"use client"

import { ChevronLeft, MoreVertical, Settings, RefreshCw, LayoutGrid, SlidersHorizontal } from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { Device } from "@/lib/api"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { Status } from "@/components/ui/status"
import { useAuth } from "@/contexts/auth-context"
import { StagingModeToggle } from "@/components/staging-mode-toggle"
import { useStagingOptional } from "@/contexts/staging-context"
import { roleClassLabel, roleLabel, type DeviceViewMode } from "@/lib/device-roles"

interface DeviceHeaderProps {
  device: Device
  onEdit?: () => void
  onDelete?: () => void
  onRefresh?: () => void
  isRefreshing?: boolean
  /** When set, shows the Simple / Advanced view switch */
  viewMode?: DeviceViewMode
  onViewModeChange?: (mode: DeviceViewMode) => void
}

export function DeviceHeader({ device, onEdit, onDelete, onRefresh, isRefreshing, viewMode, onViewModeChange }: DeviceHeaderProps) {
  const { canManageDevices } = useAuth()
  const router = useRouter()

  // Back goes to wherever the user came from (devices list, dashboard, a Kea page). With no
  // history, e.g. a link opened in a new tab, it falls back to the devices list. It used to
  // link to "/", the public landing page, whose only way forward is the login screen.
  const goBack = (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return  // let the browser open /devices in a new tab
    e.preventDefault()
    if (window.history.length > 1) router.back()
    else router.push("/devices")
  }
  const staging = useStagingOptional()
  const statusType = device.status === "online" ? "online" : device.status === "offline" ? "offline" : "unknown"

  // Display name priority: identity > name > host
  const displayName = device.identity || device.name || device.host
  // NetBox role name; devices added by hand show their behaviour class instead so the header still says what it is
  const role = roleLabel(device) ?? roleClassLabel(device)
  const showViewSwitch = viewMode !== undefined && onViewModeChange !== undefined

  return (
    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 p-4 bg-card rounded-lg">
      <div className="flex items-center gap-4">
        <Link
          href="/devices"
          onClick={goBack}
          aria-label="Back"
          className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>

        <div className="flex flex-col">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-xl font-semibold tracking-tight text-foreground">{displayName}</h1>
            <Status
              status={statusType}
              showLabel
              size="sm"
              pulse={statusType === "online"}
            />
            {role && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground" title={device.role_source ? `Role source: ${device.role_source}` : undefined}>
                {role}
              </span>
            )}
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
        {showViewSwitch && (
          <div className="flex items-center p-0.5 bg-secondary rounded-lg" role="tablist" aria-label="View mode">
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "simple"}
              onClick={() => onViewModeChange("simple")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors ${
                viewMode === "simple" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Simple
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === "advanced"}
              onClick={() => onViewModeChange("advanced")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md transition-colors ${
                viewMode === "advanced" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Advanced
            </button>
          </div>
        )}
        {staging && canManageDevices && viewMode !== "simple" && (
          <StagingModeToggle />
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
