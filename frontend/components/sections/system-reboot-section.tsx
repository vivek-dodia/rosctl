"use client"

import { useState } from "react"
import { Loader2, Power, RefreshCw, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"

interface SystemRebootSectionProps {
  deviceId: number
}

export function SystemRebootSection({ deviceId }: SystemRebootSectionProps) {
  const [loading, setLoading] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Reboot</h2>
      </div>

      <div className="bg-card rounded-lg p-6">
        <div className="flex items-start gap-4 mb-6">
          <div className="p-3 rounded-lg bg-[#EF4444]/10">
            <AlertTriangle className="h-6 w-6 text-[#EF4444]" />
          </div>
          <div>
            <h3 className="text-sm font-medium text-foreground mb-1">Caution: System Operations</h3>
            <p className="text-sm text-muted-foreground">
              Reboot and shutdown operations will interrupt all network services on this device.
              These operations are currently disabled in this interface for safety.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 border border-[#F59E0B]/30 rounded-xl bg-[#F59E0B]/5">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-lg bg-[#F59E0B]/10">
                <RefreshCw className="h-5 w-5 text-[#F59E0B]" />
              </div>
              <div>
                <h4 className="text-sm font-medium text-foreground">Reboot</h4>
                <p className="text-xs text-muted-foreground">Restart the router</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Reboots the device gracefully. All connections will be dropped and services will be
              unavailable until the device completes startup (typically 30-60 seconds).
            </p>
            <Button variant="outline" size="sm" disabled className="w-full border-[#F59E0B]/30 text-[#F59E0B]">
              <RefreshCw className="h-4 w-4 mr-2" />
              Reboot Device (Disabled)
            </Button>
          </div>

          <div className="p-4 border border-[#EF4444]/30 rounded-xl bg-[#EF4444]/5">
            <div className="flex items-center gap-3 mb-3">
              <div className="p-2 rounded-lg bg-[#EF4444]/10">
                <Power className="h-5 w-5 text-[#EF4444]" />
              </div>
              <div>
                <h4 className="text-sm font-medium text-foreground">Shutdown</h4>
                <p className="text-xs text-muted-foreground">Power off the router</p>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Shuts down the device completely. Physical intervention will be required to power
              the device back on. Use with extreme caution.
            </p>
            <Button variant="outline" size="sm" disabled className="w-full border-[#EF4444]/30 text-[#EF4444]">
              <Power className="h-4 w-4 mr-2" />
              Shutdown Device (Disabled)
            </Button>
          </div>
        </div>

        <div className="mt-6 p-4 bg-secondary/50 rounded-xl">
          <h4 className="text-sm font-medium text-foreground mb-2">To reboot/shutdown via CLI:</h4>
          <div className="space-y-2">
            <div>
              <p className="text-xs text-muted-foreground mb-1">Reboot:</p>
              <code className="text-xs text-foreground bg-foreground/10 px-2 py-1 rounded block">
                /system reboot
              </code>
            </div>
            <div>
              <p className="text-xs text-muted-foreground mb-1">Shutdown:</p>
              <code className="text-xs text-foreground bg-foreground/10 px-2 py-1 rounded block">
                /system shutdown
              </code>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
