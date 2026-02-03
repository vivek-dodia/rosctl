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
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Returns all devices the user has access to.</p>
          <div className="mb-3">
            <div className="text-sm font-medium mb-1">Query Parameters</div>
            <ul className="text-sm text-muted-foreground space-y-1">
              <li><code className="text-foreground">status_filter</code> - Filter by status (online, offline)</li>
              <li><code className="text-foreground">site_id</code> - Filter by site ID</li>
              <li><code className="text-foreground">search</code> - Search by name, host, or identity</li>
            </ul>
          </div>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "devices": [
    {
      "id": 1,
      "name": "Office Router",
      "host": "192.168.1.1",
      "api_port": 8728,
      "connection_mode": "direct",
      "status": "online",
      "version": "7.12",
      "site_id": 1,
      "site_name": "Main Office",
      "last_seen": "2024-01-15T10:30:00Z"
    }
  ],
  "total": 1
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Create Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Add a new device to rosctl.</p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Request Body</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "name": "Office Router",
  "host": "192.168.1.1",
  "api_port": 8728,
  "api_user": "admin",
  "api_password": "secret",
  "site_id": 1,
  "api_ssl": false
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Get detailed information about a specific device.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Update Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">PUT</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Update device configuration.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Delete Device</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Remove a device from rosctl.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Device Statuses</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/status</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Lightweight endpoint that returns device statuses from the database (no live API calls).
            Used for fast polling in the UI.
          </p>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "statuses": [
    {
      "id": 1,
      "status": "online",
      "last_seen": "2024-01-15T10:30:00Z"
    }
  ]
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Dashboard Stats</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/dashboard</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Get aggregated fleet statistics including device counts, connection modes, and firmware update status.
          </p>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "stats": {
    "total_devices": 10,
    "online_count": 8,
    "offline_count": 2,
    "unknown_count": 0,
    "online_percentage": 80.0,
    "direct_mode_count": 6,
    "agent_mode_count": 4,
    "devices_needing_update": 3,
    "latest_stable_version": "7.16",
    "latest_lts_version": "6.49.17"
  },
  "outdated_devices": [
    {
      "id": 1,
      "name": "Router-1",
      "identity": "MikroTik",
      "current_version": "7.14",
      "latest_version": "7.16"
    }
  ]
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Rate Limiting</h2>
        <p className="text-muted-foreground">
          API endpoints are rate-limited to prevent abuse:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Login</strong> - 5 requests/minute</li>
          <li><strong>Register</strong> - 3 requests/minute</li>
          <li><strong>Device Create</strong> - 10 requests/minute</li>
          <li><strong>Device Test</strong> - 10 requests/minute</li>
          <li><strong>Device Command</strong> - 30 requests/minute</li>
        </ul>
      </div>
    </div>
  )
}
