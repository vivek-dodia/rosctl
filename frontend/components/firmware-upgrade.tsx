"use client"

import { Download, Calendar, Clock, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useState } from "react"

interface FirmwareUpgradeProps {
  selectedDevices: string[]
}

export function FirmwareUpgrade({ selectedDevices }: FirmwareUpgradeProps) {
  const [scheduleMode, setScheduleMode] = useState<"now" | "scheduled">("now")

  return (
    <div className="bg-card rounded-lg p-6">
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="p-3 bg-foreground/10 rounded-xl">
            <Download className="h-6 w-6 text-foreground" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-foreground">RouterOS 7.14.2 (stable)</h2>
            <p className="text-sm text-muted-foreground">Latest stable release - Released Dec 1, 2024</p>
            <div className="flex items-center gap-4 mt-2">
              <span className="text-xs text-muted-foreground">Changelog: Bug fixes, security updates</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Schedule Options */}
          <div className="flex items-center gap-1 p-1 bg-secondary rounded-lg">
            <button
              onClick={() => setScheduleMode("now")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors flex items-center gap-1 ${
                scheduleMode === "now" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="h-3 w-3" />
              Now
            </button>
            <button
              onClick={() => setScheduleMode("scheduled")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors flex items-center gap-1 ${
                scheduleMode === "scheduled"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Calendar className="h-3 w-3" />
              Schedule
            </button>
          </div>

          <Button className="bg-foreground text-white hover:bg-[#00A0CC]" disabled={selectedDevices.length === 0}>
            <Download className="h-4 w-4 mr-1" />
            Upgrade {selectedDevices.length > 0 ? `(${selectedDevices.length})` : ""}
          </Button>
        </div>
      </div>

      {selectedDevices.length === 0 && (
        <div className="flex items-center gap-2 mt-4 p-3 bg-secondary rounded-lg">
          <AlertCircle className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">Select devices from the grid below to upgrade</span>
        </div>
      )}
    </div>
  )
}
