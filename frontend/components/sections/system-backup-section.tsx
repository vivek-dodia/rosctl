"use client"

import { useState } from "react"
import { Loader2, Download, Upload, HardDrive, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

interface SystemBackupSectionProps {
  deviceId: number
}

export function SystemBackupSection({ deviceId }: SystemBackupSectionProps) {
  const [loading, setLoading] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Backup</h2>
      </div>

      <div className="bg-card rounded-lg p-6">
        <div className="flex items-start gap-4 mb-6">
          <div className="p-3 rounded-lg bg-[#F59E0B]/10">
            <AlertTriangle className="h-6 w-6 text-[#F59E0B]" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground mb-1">Backup Operations</h3>
            <p className="text-sm text-muted-foreground">
              Backup and export operations require write permissions on the device.
              These operations are currently view-only in this interface.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 border border-border rounded-xl">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-lg bg-foreground/10">
                <Download className="h-5 w-5 text-foreground" />
              </div>
              <div>
                <h4 className="text-sm font-medium text-foreground">Binary Backup</h4>
                <p className="text-xs text-muted-foreground">Full system backup (.backup)</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Creates a complete binary backup of the router configuration including passwords and certificates.
              Can only be restored on the same router.
            </p>
            <Button variant="outline" size="sm" disabled className="w-full">
              <Download className="h-4 w-4 mr-2" />
              Create Backup (Read-only mode)
            </Button>
          </div>

          <div className="p-4 border border-border rounded-xl">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-lg bg-[#8B5CF6]/10">
                <HardDrive className="h-5 w-5 text-[#8B5CF6]" />
              </div>
              <div>
                <h4 className="text-sm font-medium text-foreground">Export Configuration</h4>
                <p className="text-xs text-muted-foreground">Text-based export (.rsc)</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Exports configuration as RouterOS commands. Useful for documentation, version control,
              and migrating configurations to different devices.
            </p>
            <Button variant="outline" size="sm" disabled className="w-full">
              <Download className="h-4 w-4 mr-2" />
              Export Config (Read-only mode)
            </Button>
          </div>
        </div>

        <div className="mt-6 p-4 bg-secondary/50 rounded-xl">
          <h4 className="text-sm font-medium text-foreground mb-2">To create backups via CLI:</h4>
          <div className="space-y-2">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Binary backup:</p>
              <code className="text-xs text-foreground bg-foreground/10 px-2 py-1 rounded block">
                /system backup save name=backup-[date]
              </code>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Export configuration:</p>
              <code className="text-xs text-foreground bg-foreground/10 px-2 py-1 rounded block">
                /export file=config-[date]
              </code>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
