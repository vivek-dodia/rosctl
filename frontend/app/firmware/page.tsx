"use client"

import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { FirmwareGrid } from "@/components/firmware-grid"
import { FirmwareUpgrade } from "@/components/firmware-upgrade"
import { useState } from "react"

export default function FirmwarePage() {
  const [selectedDevices, setSelectedDevices] = useState<string[]>([])

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-6 p-6 pt-20 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-foreground">Firmware Management</h1>
                <p className="text-sm text-muted-foreground">Manage RouterOS versions across your fleet</p>
              </div>
            </div>

            <FirmwareUpgrade selectedDevices={selectedDevices} />
            <FirmwareGrid selectedDevices={selectedDevices} onSelectionChange={setSelectedDevices} />
          </div>
        </main>
      </div>
    </div>
  )
}
