export default function ApiOverviewPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">API Reference</h1>
        <p className="text-xl text-muted-foreground">
          Integrate with rosctl using the REST API.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Base URL</h2>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">http://localhost:8000/api/v1</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Authentication</h2>
        <p className="text-muted-foreground">
          All API requests require a Bearer token. Obtain a token by calling the login endpoint:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`POST /api/v1/auth/login
Content-Type: application/json

{
  "username": "your-username",
  "password": "your-password"
}`}</code>
        </pre>
        <p className="text-muted-foreground mt-3">
          Include the token in subsequent requests:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`Authorization: Bearer <your-token>`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Endpoints</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices</code>
            </div>
            <p className="text-sm text-muted-foreground">List all devices</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices</code>
            </div>
            <p className="text-sm text-muted-foreground">Add a new device</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Get device details</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/command</code>
            </div>
            <p className="text-sm text-muted-foreground">Execute a command on the device</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/backups</code>
            </div>
            <p className="text-sm text-muted-foreground">List backups for a device</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/backups</code>
            </div>
            <p className="text-sm text-muted-foreground">Create a new backup</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Get backup details with config content</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{id}`}/download</code>
            </div>
            <p className="text-sm text-muted-foreground">Download backup as .rsc file</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{id}`}/push-github</code>
            </div>
            <p className="text-sm text-muted-foreground">Push backup to GitHub repository</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Delete a backup</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/credentials</code>
            </div>
            <p className="text-sm text-muted-foreground">List saved credential sets (admin only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/credentials</code>
            </div>
            <p className="text-sm text-muted-foreground">Create a new credential set (admin only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/credentials/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Delete a credential set (admin only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging</code>
            </div>
            <p className="text-sm text-muted-foreground">Get staging settings and pending count</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes</code>
            </div>
            <p className="text-sm text-muted-foreground">List staged changes with status filter</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/execute</code>
            </div>
            <p className="text-sm text-muted-foreground">Execute approved staged changes</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/settings/logs</code>
            </div>
            <p className="text-sm text-muted-foreground">List system logs with filtering (level, category, device_id, search)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/settings/logs/stats</code>
            </div>
            <p className="text-sm text-muted-foreground">Get log statistics (counts by level/category)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/settings/logs</code>
            </div>
            <p className="text-sm text-muted-foreground">Clear all system logs (superuser only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/settings/netbox/test</code>
            </div>
            <p className="text-sm text-muted-foreground">Test NetBox connection and return version</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/settings/netbox/fetch</code>
            </div>
            <p className="text-sm text-muted-foreground">Trigger manual NetBox device sync</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/mac-vendor/lookup</code>
            </div>
            <p className="text-sm text-muted-foreground">Look up vendor for a MAC address (query param: mac)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/mac-vendor/lookup/batch</code>
            </div>
            <p className="text-sm text-muted-foreground">Look up vendors for multiple MAC addresses (max 100)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/mac-vendor/stats</code>
            </div>
            <p className="text-sm text-muted-foreground">Get OUI database statistics</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/mac-vendor/update</code>
            </div>
            <p className="text-sm text-muted-foreground">Download/update the OUI database from IEEE</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/resource</code>
            </div>
            <p className="text-sm text-muted-foreground">CRUD operations (add/set/remove/enable/disable) on RouterOS resources</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/system/reboot</code>
            </div>
            <p className="text-sm text-muted-foreground">Reboot device (admin+ only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/system/shutdown</code>
            </div>
            <p className="text-sm text-muted-foreground">Shutdown device (admin+ only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/firmware</code>
            </div>
            <p className="text-sm text-muted-foreground">Get latest RouterOS versions (stable + LTS)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/firmware/check</code>
            </div>
            <p className="text-sm text-muted-foreground">Check if update available for a specific version</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">WS</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/terminal</code>
            </div>
            <p className="text-sm text-muted-foreground">SSH terminal WebSocket proxy (direct mode)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">WS</span>
              <code className="text-sm font-mono">/api/v1/agent/ws</code>
            </div>
            <p className="text-sm text-muted-foreground">Container agent WebSocket connection</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/users/me</code>
            </div>
            <p className="text-sm text-muted-foreground">Get current user info with effective permissions</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/permission-sets</code>
            </div>
            <p className="text-sm text-muted-foreground">List permission sets (superuser only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/permission-sets</code>
            </div>
            <p className="text-sm text-muted-foreground">Create permission set (superuser only)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/permission-sets/actions</code>
            </div>
            <p className="text-sm text-muted-foreground">List all available permission actions</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/dns/flush</code>
            </div>
            <p className="text-sm text-muted-foreground">Flush device DNS cache</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/interface/{`{name}`}/traffic</code>
            </div>
            <p className="text-sm text-muted-foreground">Real-time interface traffic statistics</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Response Format</h2>
        <p className="text-muted-foreground">
          Responses are JSON. The API returns data directly without a wrapper object. Examples:
        </p>
        <div className="space-y-3">
          <div>
            <div className="text-sm font-medium mb-1">Login response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono">{`{
  "access_token": "eyJhbG...",
  "token_type": "bearer",
  "user": { "id": 1, "username": "admin", ... }
}`}</pre>
          </div>
          <div>
            <div className="text-sm font-medium mb-1">List devices response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono">{`[
  { "id": 1, "host": "192.168.1.1", "identity": "MikroTik", ... },
  { "id": 2, "host": "192.168.1.2", "identity": "Office-Router", ... }
]`}</pre>
          </div>
          <div>
            <div className="text-sm font-medium mb-1">Error response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono">{`{
  "detail": "Not authenticated"
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Rate Limiting</h2>
        <p className="text-muted-foreground">
          API endpoints have per-endpoint rate limits. Exceeding the limit returns a 429 status code.
        </p>
        <ul className="list-disc list-inside space-y-1 text-muted-foreground text-sm">
          <li><strong>Login</strong> - 5 requests per minute</li>
          <li><strong>Register</strong> - 3 requests per minute</li>
          <li><strong>Device commands</strong> - 30 requests per minute</li>
        </ul>
      </div>
    </div>
  )
}
