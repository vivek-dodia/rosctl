export default function ApiDevicesPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Devices API</h1>
        <p className="text-xl text-muted-foreground">
          Manage RouterBoard devices programmatically.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">List Devices</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/devices</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Returns all devices the user has access to.</p>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`[
  {
    "id": 1,
    "name": "Office Router",
    "host": "192.168.1.1",
    "port": 8728,
    "connection_mode": "direct",
    "status": "online",
    "version": "7.12",
    "last_seen": "2024-01-15T10:30:00Z"
  }
]`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Create Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/devices</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Add a new device to rosctl.</p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Request Body</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "name": "Office Router",
  "host": "192.168.1.1",
  "port": 8728,
  "username": "admin",
  "password": "secret",
  "connection_mode": "direct",
  "use_ssl": false
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Get detailed information about a specific device.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Update Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-orange-500/20 text-orange-400 text-xs font-mono rounded">PUT</span>
            <code className="text-sm font-mono">/api/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Update device configuration.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Delete Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-red-500/20 text-red-400 text-xs font-mono rounded">DELETE</span>
            <code className="text-sm font-mono">/api/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Remove a device from rosctl.</p>
        </div>
      </div>
    </div>
  )
}
