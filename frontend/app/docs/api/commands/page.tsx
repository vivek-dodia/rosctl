export default function ApiCommandsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Commands API</h1>
        <p className="text-xl text-muted-foreground">
          Execute RouterOS commands via the API.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Execute Command</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/command</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Execute a RouterOS API command on the specified device.
          </p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Request Body</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "command": "/system/resource/print"
}`}</pre>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Response</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "success": true,
  "data": [
    {
      "uptime": "1w2d3h4m5s",
      "cpu-load": "5",
      "free-memory": "512000000",
      "total-memory": "1024000000",
      "architecture-name": "arm64"
    }
  ]
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Common Commands</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <code className="text-sm font-mono">/system/resource/print</code>
            <p className="text-sm text-muted-foreground mt-1">Get system resources (CPU, memory, uptime)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/print</code>
            <p className="text-sm text-muted-foreground mt-1">List all network interfaces</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/address/print</code>
            <p className="text-sm text-muted-foreground mt-1">List IP addresses</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <code className="text-sm font-mono">/system/identity/print</code>
            <p className="text-sm text-muted-foreground mt-1">Get device identity/name</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Command with Parameters</h2>
        <p className="text-muted-foreground">
          Some commands accept parameters:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`{
  "command": "/ping",
  "params": {
    "address": "8.8.8.8",
    "count": "4"
  }
}`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Resource CRUD Operations</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/resource</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Perform CRUD operations on RouterOS resources with safety guards.
          </p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Actions</div>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                <li><code className="bg-secondary px-1 rounded">add</code> - Create new resource</li>
                <li><code className="bg-secondary px-1 rounded">set</code> - Update existing resource</li>
                <li><code className="bg-secondary px-1 rounded">remove</code> - Delete resource</li>
                <li><code className="bg-secondary px-1 rounded">enable</code> - Enable disabled resource</li>
                <li><code className="bg-secondary px-1 rounded">disable</code> - Disable resource</li>
              </ul>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Example: Create VLAN</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "resource": "/interface/vlan",
  "action": "add",
  "data": {
    "name": "vlan100",
    "vlan_id": "100",
    "interface": "ether1"
  }
}`}</pre>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Example: Delete Resource</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "resource": "/interface/vlan",
  "action": "remove",
  "id": "*1E"
}`}</pre>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Response</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "success": true,
  "message": "Resource created successfully",
  "data": { "id": "*1F" }
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Supported Resources</h2>
        <p className="text-muted-foreground">
          Only whitelisted resources can be modified for security:
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/vlan</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/bridge</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/bridge/port</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/bridge/vlan</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/bonding</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/interface/list</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/address</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/route</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/pool</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/firewall/filter</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/firewall/nat</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/firewall/mangle</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/firewall/raw</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/firewall/address-list</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/dns/static</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/dhcp-server</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/dhcp-server/network</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ip/dhcp-server/lease</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/queue/simple</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/queue/tree</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/system/scheduler</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/system/script</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ppp/secret</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/ppp/profile</code>
          </div>
          <div className="p-3 border border-border rounded-lg">
            <code className="text-sm font-mono">/tool/netwatch</code>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Safety Guards</h2>
        <p className="text-muted-foreground leading-7">
          Before executing any CRUD operation, the backend verifies device identity:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Serial number is checked against the database record</li>
          <li>System identity is verified as fallback for CHR/x86 devices</li>
          <li>Operations are aborted if device identity doesn&apos;t match</li>
          <li>All operations are logged with device ID, action, and parameters</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Error Handling</h2>
        <p className="text-muted-foreground">
          Command errors return appropriate status codes:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><code className="bg-secondary px-1.5 py-0.5 rounded text-sm">400</code> - Invalid command syntax or missing required fields</li>
          <li><code className="bg-secondary px-1.5 py-0.5 rounded text-sm">403</code> - Resource not in whitelist</li>
          <li><code className="bg-secondary px-1.5 py-0.5 rounded text-sm">404</code> - Device not found</li>
          <li><code className="bg-secondary px-1.5 py-0.5 rounded text-sm">409</code> - Device identity mismatch (safety abort)</li>
          <li><code className="bg-secondary px-1.5 py-0.5 rounded text-sm">503</code> - Device offline</li>
        </ul>
      </div>
    </div>
  )
}
