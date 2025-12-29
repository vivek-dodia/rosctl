export default function BackupsApiPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Backups API</h1>
        <p className="text-xl text-muted-foreground">
          Create, retrieve, and manage RouterOS configuration backups.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Endpoints</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{device_id}`}/backups</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">List all backups for a device.</p>
            <div className="text-xs text-muted-foreground">
              <strong>Response:</strong> Array of backup objects with id, version, size_bytes, created_at, git_pushed
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{device_id}`}/backups</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Create a new backup for a device.</p>
            <div className="text-xs text-muted-foreground space-y-1">
              <div><strong>Direct Mode:</strong> Connects via SSH to run /export</div>
              <div><strong>Container Agent:</strong> Agent runs /export internally via SSH</div>
              <div><strong>Response:</strong> Backup object with id, version, size_bytes, created_at</div>
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{backup_id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Get backup details including full configuration content.</p>
            <div className="text-xs text-muted-foreground">
              <strong>Response:</strong> Full backup object including config field with RouterOS script
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{backup_id}`}/download</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Download backup as a .rsc file.</p>
            <div className="text-xs text-muted-foreground">
              <strong>Response:</strong> File download with Content-Disposition header
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{backup_id}`}/push-github</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Push backup to configured GitHub repository.</p>
            <div className="text-xs text-muted-foreground space-y-1">
              <div><strong>Requires:</strong> GitHub integration enabled in Settings</div>
              <div><strong>Path:</strong> backups/{`{device_name}`}/{`{timestamp}`}.rsc</div>
              <div><strong>Response:</strong> {"{ commit_sha: string }"}</div>
            </div>
          </div>

          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-red-500/20 text-red-400 text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/backups/{`{backup_id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground mb-3">Delete a backup from the database.</p>
            <div className="text-xs text-muted-foreground">
              <strong>Note:</strong> Does not remove from GitHub if already pushed
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Example: Create Backup</h2>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`POST /api/v1/devices/1/backups
Authorization: Bearer <token>

Response:
{
  "id": 42,
  "device_id": 1,
  "version": "7.20.6 (stable)",
  "size_bytes": 4309,
  "created_at": "2025-12-29T18:53:08Z",
  "git_pushed": false,
  "git_commit_sha": null
}`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Example: Get Backup with Config</h2>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`GET /api/v1/backups/42
Authorization: Bearer <token>

Response:
{
  "id": 42,
  "device_id": 1,
  "version": "7.20.6 (stable)",
  "size_bytes": 4309,
  "created_at": "2025-12-29T18:53:08Z",
  "git_pushed": false,
  "git_commit_sha": null,
  "config": "# 2025-12-29 18:53:08 by RouterOS 7.20.6\\n# software id = ..."
}`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">SSH Requirements</h2>
        <p className="text-muted-foreground">
          The <code className="px-1.5 py-0.5 bg-muted rounded text-sm">/export</code> command is only available
          via CLI, not the RouterOS API. Therefore, backups require SSH access:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Direct Mode:</strong> SSH must be enabled on the device. Uses SSH credentials if configured, otherwise API credentials.</li>
          <li><strong>Container Agent:</strong> Agent connects to localhost SSH internally. No external SSH required.</li>
          <li><strong>MQTT Mode:</strong> Backups not supported (no SSH proxy capability).</li>
        </ul>
      </div>
    </div>
  )
}
