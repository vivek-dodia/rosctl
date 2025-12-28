import Link from "next/link"
import { ArrowRight, Wifi, Radio, Container } from "lucide-react"

export default function ConnectionModesPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Connection Modes</h1>
        <p className="text-xl text-muted-foreground">
          rosctl supports three different ways to connect to your RouterOS devices.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground leading-7">
          Each connection mode has its own advantages depending on your network topology,
          security requirements, and use case. You can mix different modes across your fleet.
        </p>
      </div>

      <div className="space-y-6">
        <Link
          href="/docs/connection-modes/direct"
          className="group block p-6 border border-border rounded-lg hover:border-foreground/20 transition-colors"
        >
          <div className="flex items-start gap-4">
            <div className="p-2 bg-secondary rounded-lg">
              <Wifi className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-xl font-semibold">Direct Mode</h3>
                <ArrowRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-muted-foreground mb-3">
                Connect directly to the RouterOS API over the network.
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-1 bg-secondary text-xs rounded">Lowest latency</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Simple setup</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Requires direct network access</span>
              </div>
            </div>
          </div>
        </Link>

        <Link
          href="/docs/connection-modes/mqtt"
          className="group block p-6 border border-border rounded-lg hover:border-foreground/20 transition-colors"
        >
          <div className="flex items-start gap-4">
            <div className="p-2 bg-secondary rounded-lg">
              <Radio className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-xl font-semibold">MQTT Mode</h3>
                <ArrowRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-muted-foreground mb-3">
                Communicate through an MQTT broker for devices behind NAT or firewalls.
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-1 bg-secondary text-xs rounded">Works behind NAT</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Requires RouterOS 7+</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Outbound only</span>
              </div>
            </div>
          </div>
        </Link>

        <Link
          href="/docs/connection-modes/container-agent"
          className="group block p-6 border border-border rounded-lg hover:border-foreground/20 transition-colors"
        >
          <div className="flex items-start gap-4">
            <div className="p-2 bg-secondary rounded-lg">
              <Container className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <h3 className="text-xl font-semibold">Container Agent</h3>
                <ArrowRight className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-muted-foreground mb-3">
                Run a lightweight agent container on the RouterBoard itself.
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="px-2 py-1 bg-secondary text-xs rounded">Most flexible</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Requires RouterOS 7.4+</span>
                <span className="px-2 py-1 bg-secondary text-xs rounded">Container support needed</span>
              </div>
            </div>
          </div>
        </Link>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Comparison</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-3 px-4 font-medium">Feature</th>
                <th className="text-left py-3 px-4 font-medium">Direct</th>
                <th className="text-left py-3 px-4 font-medium">MQTT</th>
                <th className="text-left py-3 px-4 font-medium">Container</th>
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              <tr className="border-b border-border">
                <td className="py-3 px-4">Setup complexity</td>
                <td className="py-3 px-4">Low</td>
                <td className="py-3 px-4">Medium</td>
                <td className="py-3 px-4">Medium</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4">Works behind NAT</td>
                <td className="py-3 px-4">No</td>
                <td className="py-3 px-4">Yes</td>
                <td className="py-3 px-4">Yes</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4">Terminal access</td>
                <td className="py-3 px-4">Yes</td>
                <td className="py-3 px-4">No</td>
                <td className="py-3 px-4">Yes</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4">Latency</td>
                <td className="py-3 px-4">Lowest</td>
                <td className="py-3 px-4">Medium</td>
                <td className="py-3 px-4">Low</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4">RouterOS version</td>
                <td className="py-3 px-4">Any</td>
                <td className="py-3 px-4">7.0+</td>
                <td className="py-3 px-4">7.4+</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
