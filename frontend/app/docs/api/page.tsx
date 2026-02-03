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
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Response Format</h2>
        <p className="text-muted-foreground">
          All responses are JSON formatted:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`{
  "success": true,
  "data": { ... },
  "message": "Operation completed"
}`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Rate Limiting</h2>
        <p className="text-muted-foreground">
          API requests are rate limited to 100 requests per minute per user.
          Exceeding this limit returns a 429 status code.
        </p>
      </div>
    </div>
  )
}
