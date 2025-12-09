import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { FleetOverview } from "@/components/fleet-overview"
import { BandwidthChart } from "@/components/bandwidth-chart"
import { RecentEvents } from "@/components/recent-events"
import { SystemHealth } from "@/components/system-health"
import { QuickDevices } from "@/components/quick-devices"

export default function Dashboard() {
  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-6 p-6 pt-20 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            {/* Fleet Stats */}
            <FleetOverview />

            {/* Charts Row */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="xl:col-span-2">
                <BandwidthChart />
              </div>
              <SystemHealth />
            </div>

            {/* Events and Quick Access Row */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RecentEvents />
              <QuickDevices />
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
