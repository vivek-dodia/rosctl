"use client"

import { useEffect, useState, useCallback } from "react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { DevicesTable } from "@/components/devices-table"
import { DevicesToolbar } from "@/components/devices-toolbar"
import { api, Device } from "@/lib/api"
import { Loader2 } from "lucide-react"

export default function DevicesPage() {
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("all")
  const [groupFilter, setGroupFilter] = useState<string>("all")
  const [selectedDevices, setSelectedDevices] = useState<number[]>([])

  const fetchDevices = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const result = await api.getDevices({
        status_filter: statusFilter !== "all" ? statusFilter : undefined,
        group: groupFilter !== "all" ? groupFilter : undefined,
        search: searchQuery || undefined,
      })
      setDevices(result.devices)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch devices")
    } finally {
      setLoading(false)
    }
  }, [statusFilter, groupFilter, searchQuery])

  useEffect(() => {
    fetchDevices()
  }, [fetchDevices])

  // Get unique groups from devices
  const groups = Array.from(new Set(devices.map((d) => d.group).filter(Boolean))) as string[]

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Devices</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  {devices.length} router{devices.length !== 1 ? "s" : ""} managed
                </p>
              </div>
            </div>

            <DevicesToolbar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              groupFilter={groupFilter}
              onGroupChange={setGroupFilter}
              groups={groups}
              selectedCount={selectedDevices.length}
              onBulkAction={(action) => console.log(action, selectedDevices)}
              onDeviceAdded={fetchDevices}
            />

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-foreground" />
              </div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button
                  onClick={fetchDevices}
                  className="mt-4 text-sm text-foreground hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : devices.length === 0 ? (
              <div className="bg-card rounded-lg p-12 text-center">
                <p className="text-muted-foreground mb-2">No devices found</p>
                <p className="text-sm text-muted-foreground">
                  Click "Add Device" to add your first RouterOS device
                </p>
              </div>
            ) : (
              <DevicesTable
                devices={devices}
                selectedDevices={selectedDevices}
                onSelectionChange={setSelectedDevices}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
