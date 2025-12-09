import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { FleetOverview } from "@/components/fleet-overview"
import { SystemHealth } from "@/components/system-health"
import { QuickDevices } from "@/components/quick-devices"
import { InterfaceOverview } from "@/components/interface-overview"

export default function Dashboard() {
  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* Fleet Stats */}
            <FleetOverview />

            {/* Interface Traffic and Fleet Status */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              <div className="xl:col-span-2">
                <InterfaceOverview />
              </div>
              <SystemHealth />
            </div>

            {/* Quick Access */}
            <QuickDevices />
          </div>
        </main>
      </div>
    </div>
  )
}
