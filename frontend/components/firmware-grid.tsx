"use client"

import { Check, AlertTriangle, ArrowUp, RotateCcw, History } from "lucide-react"
import { useEffect, useState } from "react"
import { api, Device } from "@/lib/api"

interface FirmwareGridProps {
  selectedDevices: number[]
  onSelectionChange: (ids: number[]) => void
}

export function FirmwareGrid({ selectedDevices, onSelectionChange }: FirmwareGridProps) {
  const [devices, setDevices] = useState<Device[]>([])

  useEffect(() => {
    api.getDevices().then((result) => {
      setDevices(result.devices)
    }).catch(console.error)
  }, [])

  const toggleDevice = (id: number) => {
    if (selectedDevices.includes(id)) {
      onSelectionChange(selectedDevices.filter((i) => i !== id))
    } else {
      onSelectionChange([...selectedDevices, id])
    }
  }

  // Display name helper
  const getDisplayName = (device: Device) => {
    return device.identity || device.name || device.host
  }

  // For now, we don't have firmware info from the API, so all devices show as "up to date"
  // TODO: Add firmware version checking via RouterOS API
  const devicesWithFirmware = devices.map((device) => ({
    ...device,
    firmware: {
      current: device.version || "Unknown",
      available: device.version || "Unknown", // Would come from MikroTik's update check
      previous: "-",
    },
  }))

  const needsUpdate = devicesWithFirmware.filter(
    (d) => d.firmware.current !== d.firmware.available && d.firmware.available !== "Unknown"
  )
  const upToDate = devicesWithFirmware.filter(
    (d) => d.firmware.current === d.firmware.available || d.firmware.available === "Unknown"
  )

  if (devices.length === 0) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <p className="text-muted-foreground">No devices found. Add a device first.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Needs Update Section */}
      {needsUpdate.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
            <h2 className="text-sm font-semibold text-foreground">Needs Update ({needsUpdate.length})</h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {needsUpdate.map((device) => {
              const isSelected = selectedDevices.includes(device.id)
              return (
                <button
                  key={device.id}
                  onClick={() => toggleDevice(device.id)}
                  className={`flex items-center gap-3 p-4 rounded-xl text-left transition-colors ${
                    isSelected
                      ? "bg-foreground/10 border border-foreground/30"
                      : "bg-card border border-[#F59E0B]/30 hover:bg-secondary"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center flex-shrink-0 ${
                      isSelected ? "bg-foreground" : "bg-muted"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 text-white" />}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground truncate">{getDisplayName(device)}</span>
                      <ArrowUp className="h-4 w-4 text-[#F59E0B] flex-shrink-0" />
                    </div>
                    <div className="flex items-center gap-2 mt-1">
                      <span className="text-xs text-[#EF4444]">{device.firmware.current}</span>
                      <span className="text-xs text-muted-foreground">→</span>
                      <span className="text-xs text-[#4ADE80]">{device.firmware.available}</span>
                    </div>
                    <span className="text-xs text-muted-foreground">{device.board || "Unknown model"}</span>
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Up to Date Section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Check className="h-4 w-4 text-[#4ADE80]" />
          <h2 className="text-sm font-semibold text-foreground">Up to Date ({upToDate.length})</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {upToDate.map((device) => (
            <div key={device.id} className="flex items-center gap-3 p-4 bg-card rounded-xl">
              <div className="w-5 h-5 rounded bg-[#4ADE80]/20 flex items-center justify-center flex-shrink-0">
                <Check className="h-3 w-3 text-[#4ADE80]" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-foreground truncate">{getDisplayName(device)}</span>
                  <div className="flex items-center gap-1">
                    <button
                      className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                      title="View history"
                    >
                      <History className="h-3.5 w-3.5" />
                    </button>
                    <button
                      className="p-1 text-muted-foreground hover:text-[#F59E0B] transition-colors"
                      title="Rollback"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs text-[#4ADE80]">{device.firmware.current}</span>
                </div>
                <span className="text-xs text-muted-foreground">{device.board || "Unknown model"}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
