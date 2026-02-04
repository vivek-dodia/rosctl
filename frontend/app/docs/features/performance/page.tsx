export default function PerformancePage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Performance</h1>
        <p className="text-xl text-muted-foreground">
          Smart API caching and request optimization for faster UI interactions.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Smart API Caching</h2>
        <p className="text-muted-foreground">
          rosctl implements intelligent client-side caching to reduce API calls and improve
          responsiveness. The caching system automatically categorizes API requests based on
          data volatility and applies appropriate caching strategies.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Request Deduplication</h2>
        <p className="text-muted-foreground">
          When multiple UI components request the same data simultaneously, rosctl automatically
          deduplicates these requests. Only one API call is made, and all components receive
          the same response. This is especially useful when switching between device sections.
        </p>
        <div className="p-4 border border-border rounded-lg bg-secondary/30">
          <div className="font-medium">Example</div>
          <p className="text-sm text-muted-foreground mt-1">
            If three components all request <code className="text-xs bg-secondary px-1 py-0.5 rounded">/interface/print</code> at
            the same time, only one API call is made to the device.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Tiered TTL Caching</h2>
        <p className="text-muted-foreground">
          Different types of data have different cache durations based on how frequently they change:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-3 px-4 font-medium">Category</th>
                <th className="text-left py-3 px-4 font-medium">TTL</th>
                <th className="text-left py-3 px-4 font-medium">Examples</th>
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              <tr className="border-b border-border">
                <td className="py-3 px-4 font-medium text-foreground">Static</td>
                <td className="py-3 px-4">5 minutes</td>
                <td className="py-3 px-4">RouterBoard info, license, identity, packages</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4 font-medium text-foreground">Structural</td>
                <td className="py-3 px-4">30 seconds</td>
                <td className="py-3 px-4">Interfaces, firewall rules, routes, DHCP config</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-3 px-4 font-medium text-foreground">Dynamic</td>
                <td className="py-3 px-4">No cache</td>
                <td className="py-3 px-4">CPU/memory, connections, leases, logs</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Data Categories</h2>

        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Static Data (5 minute cache)</div>
            <p className="text-sm text-muted-foreground mt-1">
              Hardware and license information that rarely changes:
            </p>
            <ul className="text-sm text-muted-foreground mt-2 list-disc list-inside">
              <li>RouterBoard information</li>
              <li>License details</li>
              <li>System identity</li>
              <li>Installed packages</li>
              <li>Users and groups</li>
              <li>Certificates</li>
              <li>Disk information</li>
            </ul>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Structural Data (30 second cache)</div>
            <p className="text-sm text-muted-foreground mt-1">
              Configuration that changes occasionally:
            </p>
            <ul className="text-sm text-muted-foreground mt-2 list-disc list-inside">
              <li>Interface configurations</li>
              <li>IP addresses and routes</li>
              <li>Firewall rules (filter, NAT, mangle, raw)</li>
              <li>Address lists</li>
              <li>DHCP server and DNS settings</li>
              <li>Routing protocols (BGP, OSPF)</li>
              <li>Queues</li>
              <li>PPP profiles and secrets</li>
              <li>IPsec policies and peers</li>
            </ul>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Dynamic Data (never cached)</div>
            <p className="text-sm text-muted-foreground mt-1">
              Real-time data that changes constantly:
            </p>
            <ul className="text-sm text-muted-foreground mt-2 list-disc list-inside">
              <li>System resources (CPU, memory)</li>
              <li>Health sensors</li>
              <li>Active connections</li>
              <li>DHCP leases</li>
              <li>ARP table</li>
              <li>Neighbor discovery</li>
              <li>Routing sessions (OSPF neighbors, BGP sessions)</li>
              <li>Logs and history</li>
              <li>Any command with &quot;monitor&quot; or &quot;active&quot;</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Manual Refresh</h2>
        <p className="text-muted-foreground">
          All section refresh buttons bypass the cache and fetch fresh data directly from the device.
          This ensures you can always get the latest data when needed, while still benefiting from
          caching during normal navigation.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Cache Invalidation</h2>
        <p className="text-muted-foreground">
          The cache is automatically invalidated when you make changes:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>After any successful add, set, remove, enable, or disable operation</li>
          <li>When navigating away from a device</li>
          <li>When manually clicking refresh buttons</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Benefits</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Faster Navigation</div>
            <p className="text-sm text-muted-foreground">
              Switching between sections loads cached data instantly instead of waiting for API calls.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Reduced Device Load</div>
            <p className="text-sm text-muted-foreground">
              Fewer API calls to RouterOS devices means less processing overhead on your routers.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Deduplicated Requests</div>
            <p className="text-sm text-muted-foreground">
              Multiple components requesting the same data only trigger one API call.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Fresh Dynamic Data</div>
            <p className="text-sm text-muted-foreground">
              Real-time metrics like CPU usage and connections are always fetched live.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
