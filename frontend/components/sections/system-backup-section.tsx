"use client"

import { useState } from "react"
import { Loader2, Download, Upload, HardDrive, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

interface SystemBackupSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemBackupSection({ deviceId }: SystemBackupSectionProps) {
  const [loading, setLoading] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Backup</h2>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        {/* Info banner */}
        <div className="flex items-start gap-3 p-4 border-b border-border bg-secondary/30">
          <AlertTriangle className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
          <p className="text-sm text-muted-foreground">
            Backup and export operations require write permissions on the device.
            These operations are currently view-only in this interface.
          </p>
        </div>

        {/* Backup options table */}
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">Type</th>
              <th className="p-4 text-left font-medium">Description</th>
              <th className="p-4 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border hover:bg-secondary/50 transition-colors">
              <td className="p-4">
                <div className="flex items-center gap-3">
                  <Download className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <span className="font-medium text-foreground">Binary Backup</span>
                    <p className="text-xs text-muted-foreground">.backup file</p>
                  </div>
                </div>
              </td>
              <td className="p-4">
                <p className="text-sm text-muted-foreground">
                  Complete backup including passwords and certificates. Same router only.
                </p>
              </td>
              <td className="p-4 text-right">
                <Button variant="outline" size="sm" disabled>
                  <Download className="h-4 w-4 mr-2" />
                  Create Backup
                </Button>
              </td>
            </tr>
            <tr className="hover:bg-secondary/50 transition-colors">
              <td className="p-4">
                <div className="flex items-center gap-3">
                  <HardDrive className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <span className="font-medium text-foreground">Export Config</span>
                    <p className="text-xs text-muted-foreground">.rsc file</p>
                  </div>
                </div>
              </td>
              <td className="p-4">
                <p className="text-sm text-muted-foreground">
                  Text-based export as RouterOS commands. For documentation and migration.
                </p>
              </td>
              <td className="p-4 text-right">
                <Button variant="outline" size="sm" disabled>
                  <Download className="h-4 w-4 mr-2" />
                  Export Config
                </Button>
              </td>
            </tr>
          </tbody>
        </table>

        {/* CLI Commands */}
        <div className="p-4 border-t border-border bg-secondary/30">
          <h4 className="text-sm font-medium text-foreground mb-3">CLI Commands</h4>
          <div className="flex gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Binary backup:</span>
              <code className="text-xs text-foreground bg-background px-2 py-1 rounded border border-border">
                /system backup save name=backup-[date]
              </code>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Export:</span>
              <code className="text-xs text-foreground bg-background px-2 py-1 rounded border border-border">
                /export file=config-[date]
              </code>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
