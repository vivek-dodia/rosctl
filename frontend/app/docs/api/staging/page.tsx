export default function StagingApiPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Staging API</h1>
        <p className="text-xl text-muted-foreground">
          API endpoints for the configuration staging workflow.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground leading-7">
          The Staging API allows you to manage configuration changes that are queued for review
          and approval before execution. All endpoints require authentication and are scoped to
          a specific device.
        </p>
      </div>

      {/* Get Staging Settings */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Staging Settings</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Get staging settings and pending change count for a device.
          </p>
          <p className="text-xs font-medium mb-2">Response:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "staging_enabled": true,
  "staging_require_different_approver": false,
  "pending_count": 3
}`}</pre>
        </div>
      </div>

      {/* Update Staging Settings */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Update Staging Settings</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">PUT</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Enable or disable staging mode for a device. Requires admin role.
          </p>
          <p className="text-xs font-medium mb-2">Request Body:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "staging_enabled": true,
  "staging_require_different_approver": true
}`}</pre>
        </div>
      </div>

      {/* List Staged Changes */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">List Staged Changes</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            List staged changes with optional status filter and pagination.
          </p>
          <p className="text-xs font-medium mb-2">Query Parameters:</p>
          <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground mb-4">
            <li><code>status_filter</code> - pending, approved, rejected, executed, failed, or all (default: pending)</li>
            <li><code>skip</code> - Number of records to skip (default: 0)</li>
            <li><code>limit</code> - Max records to return (default: 50, max: 100)</li>
          </ul>
          <p className="text-xs font-medium mb-2">Response:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "changes": [
    {
      "id": 1,
      "uuid": "550e8400-e29b-41d4-a716-446655440000",
      "device_id": 5,
      "resource": "/interface/vlan",
      "action": "add",
      "resource_item_id": null,
      "data": {
        "name": "vlan100",
        "vlan-id": "100",
        "interface": "ether1"
      },
      "original_state": null,
      "status": "pending",
      "priority": 0,
      "description": "Create VLAN 100",
      "created_by": {
        "id": 1,
        "username": "admin"
      },
      "reviewed_by": null,
      "reviewed_at": null,
      "review_comment": null,
      "executed_at": null,
      "execution_result": null,
      "created_at": "2025-01-21T10:30:00Z",
      "updated_at": "2025-01-21T10:30:00Z"
    }
  ],
  "total": 1,
  "pending_count": 1,
  "approved_count": 0
}`}</pre>
        </div>
      </div>

      {/* Create Staged Change */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Stage a Change</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Stage a new configuration change. Staging must be enabled on the device.
          </p>
          <p className="text-xs font-medium mb-2">Request Body:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "resource": "/interface/vlan",
  "action": "add",
  "data": {
    "name": "vlan100",
    "vlan-id": "100",
    "interface": "ether1"
  },
  "description": "Create VLAN 100 on ether1",
  "priority": 0
}`}</pre>
          <p className="text-xs font-medium mb-2 mt-4">Actions:</p>
          <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
            <li><code>add</code> - Create new resource (requires data)</li>
            <li><code>set</code> - Update existing resource (requires resource_item_id and data)</li>
            <li><code>remove</code> - Delete resource (requires resource_item_id)</li>
            <li><code>enable</code> - Enable disabled resource (requires resource_item_id)</li>
            <li><code>disable</code> - Disable resource (requires resource_item_id)</li>
          </ul>
        </div>
      </div>

      {/* Get Staged Change */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Staged Change</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes/{`{change_id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">
            Get detailed information about a specific staged change.
          </p>
        </div>
      </div>

      {/* Update Staged Change */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Update Staged Change</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">PATCH</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes/{`{change_id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Update a pending staged change. Only pending changes can be modified. Requires admin role.
          </p>
          <p className="text-xs font-medium mb-2">Request Body (all fields optional):</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "data": { ... },
  "description": "Updated description",
  "priority": 1
}`}</pre>
        </div>
      </div>

      {/* Delete Staged Change */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Delete Staged Change</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes/{`{change_id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">
            Delete a staged change. Executed changes cannot be deleted. Requires admin role.
          </p>
        </div>
      </div>

      {/* Approve Changes */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Approve Changes</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/approve</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Approve one or more pending changes. Requires admin role.
          </p>
          <p className="text-xs font-medium mb-2">Request Body:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "change_ids": [1, 2, 3],
  "comment": "Approved for maintenance window"
}`}</pre>
          <p className="text-xs font-medium mb-2 mt-4">Response:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "success": true,
  "processed": 3,
  "failed": 0,
  "errors": null
}`}</pre>
        </div>
      </div>

      {/* Reject Changes */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Reject Changes</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/reject</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Reject one or more pending or approved changes. Requires admin role.
          </p>
          <p className="text-xs font-medium mb-2">Request Body:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "change_ids": [1, 2],
  "comment": "Rejected - incorrect VLAN ID"
}`}</pre>
        </div>
      </div>

      {/* Execute Changes */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Execute Changes</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-2">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/execute</code>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Execute approved staged changes on the device. Changes are automatically sorted by
            dependency order. Requires admin role.
          </p>
          <p className="text-xs font-medium mb-2">Request Body:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "change_ids": [1, 2, 3]
}

// Or execute all approved changes:
{
  "change_ids": []
}`}</pre>
          <p className="text-xs font-medium mb-2 mt-4">Response:</p>
          <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`{
  "success": true,
  "executed": 3,
  "failed": 0,
  "skipped": 0,
  "results": [
    {
      "id": 1,
      "uuid": "550e8400-e29b-41d4-a716-446655440000",
      "resource": "/interface/vlan",
      "action": "add",
      "success": true,
      "result": { "id": "*1E" }
    },
    {
      "id": 2,
      "uuid": "550e8400-e29b-41d4-a716-446655440001",
      "resource": "/interface/bridge/port",
      "action": "add",
      "success": true,
      "result": { "id": "*2A" }
    }
  ]
}`}</pre>
        </div>
      </div>

      {/* Error Handling */}
      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Error Handling</h2>
        <p className="text-muted-foreground">
          Common error responses:
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">400</span>
              <span className="text-sm font-medium">Bad Request</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Staging not enabled, invalid status transition, or missing required fields
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">403</span>
              <span className="text-sm font-medium">Forbidden</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Cannot approve own change when require_different_approver is enabled
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">404</span>
              <span className="text-sm font-medium">Not Found</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Device or staged change not found
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">502</span>
              <span className="text-sm font-medium">Bad Gateway</span>
            </div>
            <p className="text-sm text-muted-foreground">
              Failed to connect to device during execution
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
