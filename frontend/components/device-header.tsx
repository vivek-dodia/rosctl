"use client"

import { ChevronLeft, Wifi, WifiOff, HelpCircle, RotateCw, Download, Terminal, MoreVertical, Settings } from "lucide-react"
import Link from "next/link"
import type { Device } from "@/lib/api"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"

const statusConfig = {
  online: { icon: Wifi, color: "text-[#4ADE80]", bg: "bg-[#4ADE80]/10", label: "Online" },
  offline: { icon: WifiOff, color: "text-[#EF4444]", bg: "bg-[#EF4444]/10", label: "Offline" },
  unknown: { icon: HelpCircle, color: "text-[#6B7280]", bg: "bg-[#6B7280]/10", label: "Unknown" },
}

interface DeviceHeaderProps {
  device: Device
  onEdit?: () => void
  onDelete?: () => void
}

export function DeviceHeader({ device, onEdit, onDelete }: DeviceHeaderProps) {
  const status = statusConfig[device.status] || statusConfig.unknown
  const StatusIcon = status.icon

  // Display name priority: identity > name > host
  const displayName = device.identity || device.name || device.host

  return (
    <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 p-6 bg-card rounded-2xl">
      <div className="flex items-center gap-4">
        <Link
          href="/devices"
          className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
        >
          <ChevronLeft className="h-5 w-5" />
        </Link>

        <div className="flex flex-col">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-foreground">{displayName}</h1>
            <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg ${status.bg}`}>
              <StatusIcon className={`h-3.5 w-3.5 ${status.color}`} />
              <span className={`text-xs ${status.color}`}>{status.label}</span>
            </div>
          </div>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-sm text-muted-foreground">{device.board || "Unknown model"}</span>
            <span className="text-sm text-muted-foreground">|</span>
            <code className="text-sm text-[#00B4E6]">{device.host}</code>
            {device.version && (
              <>
                <span className="text-sm text-muted-foreground">|</span>
                <span className="text-sm text-muted-foreground">ROS {device.version}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm">
          <Terminal className="h-4 w-4 mr-1.5" />
          Terminal
        </Button>
        <Button variant="outline" size="sm">
          <Download className="h-4 w-4 mr-1.5" />
          Backup
        </Button>
        <Button variant="outline" size="sm">
          <RotateCw className="h-4 w-4 mr-1.5" />
          Reboot
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="px-2 bg-transparent">
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="bg-[#0D0D0D] border-[#333]">
            <DropdownMenuItem
              className="text-white focus:bg-[#1A1A1A] focus:text-white cursor-pointer"
              onClick={onEdit}
            >
              <Settings className="h-4 w-4 mr-2" />
              Edit Device
            </DropdownMenuItem>
            <DropdownMenuItem className="text-white focus:bg-[#1A1A1A] focus:text-white cursor-pointer">
              Update Firmware
            </DropdownMenuItem>
            <DropdownMenuItem className="text-white focus:bg-[#1A1A1A] focus:text-white cursor-pointer">
              Export Config
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-[#333]" />
            <DropdownMenuItem
              className="text-[#EF4444] focus:bg-[#1A1A1A] focus:text-[#EF4444] cursor-pointer"
              onClick={onDelete}
            >
              Remove Device
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  )
}
