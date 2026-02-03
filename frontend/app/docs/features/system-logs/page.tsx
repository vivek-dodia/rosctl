export default function SystemLogsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">System Logs</h1>
        <p className="text-xl text-muted-foreground">
          View and analyze internal system events, connection errors, and operational logs.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground">
          rosctl maintains comprehensive internal logs that capture connection errors, health check
          failures, command execution results, and other system events. Logs are stored in the database
          with automatic 7-day rolling retention.
        </p>
        <p className="text-muted-foreground">
          Access system logs from <strong>Settings → System Logs</strong> or via the API.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Log Categories</h2>
        <p className="text-muted-foreground">
          Logs are organized by category to help you quickly find relevant events:
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Health Check</div>
            <p className="text-sm text-muted-foreground">
              Device status changes, SNMP/ping failures, timeout errors, health check summaries
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Connection</div>
            <p className="text-sm text-muted-foreground">
              API connection tests, SSH failures, credential errors
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Command</div>
            <p className="text-sm text-muted-foreground">
              RouterOS command execution success/failure, resource CRUD operations
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Agent</div>
            <p className="text-sm text-muted-foreground">
              Agent connect/disconnect events, registration, MQTT message handling
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Auth</div>
            <p className="text-sm text-muted-foreground">
              Login attempts (success/failure), invalid tokens, authentication events
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Device</div>
            <p className="text-sm text-muted-foreground">
              Device add/update/delete operations, resource actions (VLAN, bridge, etc.)
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Backup</div>
            <p className="text-sm text-muted-foreground">
              Backup creation, deletion, GitHub push success/failure
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Enrollment</div>
            <p className="text-sm text-muted-foreground">
              Device adoption, rejection, enrollment key usage
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Settings</div>
            <p className="text-sm text-muted-foreground">
              System configuration changes (MQTT, SNMP, GitHub settings)
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">User</div>
            <p className="text-sm text-muted-foreground">
              User create/update/delete operations (superuser only)
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Staging</div>
            <p className="text-sm text-muted-foreground">
              Configuration staging mode changes, approvals, rejections, executions
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">NetBox</div>
            <p className="text-sm text-muted-foreground">
              NetBox sync operations, device imports, connection tests
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Log Levels</h2>
        <p className="text-muted-foreground">
          Each log entry has a severity level:
        </p>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-20 text-sm font-medium">Critical</span>
            <span className="text-muted-foreground">System failures requiring immediate attention</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-sm font-medium">Error</span>
            <span className="text-muted-foreground">Operation failures (connection errors, command failures)</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-sm font-medium">Warning</span>
            <span className="text-muted-foreground">Potential issues (device offline, authentication failures)</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-sm font-medium">Info</span>
            <span className="text-muted-foreground">Normal operations (logins, device changes, backups)</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-20 text-sm font-medium">Debug</span>
            <span className="text-muted-foreground">Detailed diagnostic information</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Using the Logs Viewer</h2>
        <p className="text-muted-foreground">
          The System Logs section in Settings provides a full-featured log viewer:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Search</strong> - Filter logs by message text</li>
          <li><strong>Level Filter</strong> - Show only specific severity levels</li>
          <li><strong>Category Filter</strong> - Filter by event category</li>
          <li><strong>Auto-refresh</strong> - Logs refresh every 10 seconds (toggle on/off)</li>
          <li><strong>Expandable Details</strong> - Click rows to view structured JSON details</li>
          <li><strong>Pagination</strong> - Navigate through logs (50 per page)</li>
          <li><strong>Clear Logs</strong> - Superusers can clear all logs</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Log Retention</h2>
        <p className="text-muted-foreground">
          Logs are automatically cleaned up to prevent database growth:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Default retention period: 7 days</li>
          <li>Cleanup runs hourly as part of the health check scheduler</li>
          <li>Logs older than the retention period are permanently deleted</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">API Endpoints</h2>
        <p className="text-muted-foreground">
          Access logs programmatically via the REST API:
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/settings/logs</code>
            </div>
            <p className="text-sm text-muted-foreground">
              List logs with filtering (level, category, device_id, search, date range) and pagination
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/settings/logs/stats</code>
            </div>
            <p className="text-sm text-muted-foreground">
              Get log statistics (counts by level, by category, date range)
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/settings/logs</code>
            </div>
            <p className="text-sm text-muted-foreground">
              Clear all logs (superuser only)
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Example API Usage</h2>
        <p className="text-muted-foreground">
          Fetch error logs from the last hour:
        </p>
        <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`GET /api/v1/settings/logs?level=error&limit=50

Response:
{
  "logs": [
    {
      "id": 123,
      "level": "error",
      "category": "connection",
      "message": "Failed to connect to device: Connection refused",
      "details": {
        "host": "192.168.1.1",
        "port": 8728,
        "error": "Connection refused"
      },
      "device_id": 5,
      "user_id": 1,
      "created_at": "2025-01-19T10:30:00Z"
    }
  ],
  "total": 1
}`}</pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Troubleshooting with Logs</h2>
        <p className="text-muted-foreground">
          Common use cases for system logs:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Device connectivity issues</strong> - Filter by category &quot;connection&quot; and the device ID</li>
          <li><strong>Authentication problems</strong> - Check &quot;auth&quot; category for login failures</li>
          <li><strong>Health check failures</strong> - Filter by &quot;health_check&quot; to see offline devices</li>
          <li><strong>Command execution errors</strong> - Look at &quot;command&quot; category with error level</li>
          <li><strong>Agent disconnections</strong> - Filter &quot;agent&quot; category for connect/disconnect events</li>
          <li><strong>NetBox sync issues</strong> - Filter &quot;netbox&quot; category for sync and import events</li>
        </ul>
      </div>
    </div>
  )
}
