export default function StagingPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Configuration Staging</h1>
        <p className="text-xl text-muted-foreground">
          Review and approve configuration changes before applying them to devices.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground leading-7">
          Configuration Staging provides a safety layer for managing RouterOS devices by allowing
          you to queue configuration changes for review before execution. Instead of immediately
          applying changes when you create a VLAN, modify a bridge, or adjust other settings,
          the changes are staged for approval.
        </p>
        <p className="text-muted-foreground leading-7">
          This workflow prevents accidental misconfigurations from immediately impacting production
          devices, enables team review of changes, and provides an audit trail of all modifications.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Enabling Staging Mode</h2>
        <p className="text-muted-foreground leading-7">
          Staging mode is configured per-device. To enable it:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Navigate to the device detail page</li>
          <li>Click the <strong>Staging Mode</strong> toggle in the device header</li>
          <li>When enabled, a badge shows the count of pending changes</li>
        </ol>
        <p className="text-muted-foreground leading-7 mt-3">
          With staging disabled, configuration changes are applied immediately as before.
          Enable staging on critical production devices where changes should be reviewed first.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How It Works</h2>
        <p className="text-muted-foreground leading-7">
          When staging mode is enabled for a device:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li><strong>Stage</strong> - Create, edit, or delete operations are queued instead of executed</li>
          <li><strong>Review</strong> - View pending changes on the Staging page with full details</li>
          <li><strong>Approve/Reject</strong> - Approve changes to mark them ready for execution, or reject to discard</li>
          <li><strong>Execute</strong> - Execute approved changes to apply them to the device</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Supported Operations</h2>
        <p className="text-muted-foreground">
          The following configuration changes can be staged:
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">VLANs</div>
            <p className="text-sm text-muted-foreground">Create, edit, enable/disable, delete VLAN interfaces</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Bridges</div>
            <p className="text-sm text-muted-foreground">Create, edit, enable/disable, delete bridge interfaces</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Bridge Ports</div>
            <p className="text-sm text-muted-foreground">Add, edit, remove ports from bridges with PVID settings</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Interfaces</div>
            <p className="text-sm text-muted-foreground">Edit interface comments directly from the interfaces table</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Other Resources</div>
            <p className="text-sm text-muted-foreground">IP addresses, firewall rules, DHCP, routes, and more</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">The Staging Page</h2>
        <p className="text-muted-foreground leading-7">
          Access the staging page from the device sidebar menu. The page displays all staged
          changes organized by status:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Pending</strong> - Changes awaiting review and approval</li>
          <li><strong>Approved</strong> - Changes approved and ready for execution</li>
          <li><strong>Executed</strong> - Successfully applied changes (history)</li>
          <li><strong>Rejected</strong> - Discarded changes (history)</li>
          <li><strong>Failed</strong> - Changes that failed during execution</li>
        </ul>
        <p className="text-muted-foreground leading-7 mt-3">
          Click any row to expand it and view the full change details, including the JSON data
          that will be sent to the device. From the expanded view you can approve, reject, or
          delete individual changes.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Bulk Operations</h2>
        <p className="text-muted-foreground leading-7">
          For efficiency, you can select multiple changes and perform bulk operations:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Bulk Approve</strong> - Approve all selected pending changes</li>
          <li><strong>Bulk Reject</strong> - Reject all selected pending or approved changes</li>
          <li><strong>Execute All</strong> - Execute all approved changes in dependency order</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Dependency Ordering</h2>
        <p className="text-muted-foreground leading-7">
          When executing multiple staged changes, rosctl automatically sorts them by dependency
          order to ensure successful execution:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Bridges are created before bridge ports</li>
          <li>VLANs are created before VLAN table entries</li>
          <li>Removals are processed in reverse order (dependents first)</li>
        </ul>
        <p className="text-muted-foreground leading-7 mt-3">
          This prevents errors like trying to add a port to a bridge that doesn&apos;t exist yet.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Change Details</h2>
        <p className="text-muted-foreground leading-7">
          Each staged change includes:
        </p>
        <div className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Resource</span>
            <span className="text-muted-foreground">The RouterOS resource path (e.g., /interface/vlan)</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Action</span>
            <span className="text-muted-foreground">add, set, remove, enable, or disable</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Data</span>
            <span className="text-muted-foreground">The configuration data to apply (JSON)</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Original State</span>
            <span className="text-muted-foreground">Snapshot of the resource at staging time (for edits)</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Description</span>
            <span className="text-muted-foreground">Human-readable summary of the change</span>
          </div>
          <div className="flex items-start gap-3">
            <span className="w-32 text-sm font-medium shrink-0">Created By</span>
            <span className="text-muted-foreground">User who staged the change</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Require Different Approver</h2>
        <p className="text-muted-foreground leading-7">
          For additional safety, you can enable the &quot;Require Different Approver&quot; setting on a device.
          When enabled, users cannot approve their own changes - a different superuser must review and approve.
        </p>
        <p className="text-muted-foreground leading-7">
          This is useful in team environments where you want peer review of all configuration changes.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Permission Sets & Staging</h2>
        <p className="text-muted-foreground leading-7">
          Users with specific permission sets (e.g., CX Tech) can make configuration changes that are
          automatically routed through staging for superuser approval. For example, a user with the
          <strong> interfaces:write</strong> permission can edit interface comments, and a user with
          <strong> bridge-ports:write</strong> can change PVID settings. All such changes are staged
          for review rather than applied immediately, providing a controlled workflow for non-admin users.
        </p>
        <p className="text-muted-foreground leading-7">
          Only superusers can approve, reject, and execute staged changes. This ensures that all
          configuration modifications are reviewed by authorized personnel before being applied.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Execution Results</h2>
        <p className="text-muted-foreground leading-7">
          After execution, each change is marked with its result:
        </p>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">executed</span>
            <span className="text-muted-foreground">Successfully applied to the device</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">failed</span>
            <span className="text-muted-foreground">Error during execution (see error details)</span>
          </div>
        </div>
        <p className="text-muted-foreground leading-7 mt-3">
          Failed changes include the error message from RouterOS, which helps diagnose issues
          like invalid parameter values or missing dependencies.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">System Logging</h2>
        <p className="text-muted-foreground leading-7">
          All staging operations are logged to System Logs for audit purposes:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Staging mode enabled/disabled</li>
          <li>Changes approved (with count)</li>
          <li>Changes rejected (with reason)</li>
          <li>Changes executed (with success/failure counts)</li>
        </ul>
        <p className="text-muted-foreground leading-7 mt-3">
          View these logs in <strong>Settings → System Logs</strong> and filter by the &quot;staging&quot; category.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">API Endpoints</h2>
        <p className="text-muted-foreground">
          Access staging programmatically via the REST API:
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging</code>
            </div>
            <p className="text-sm text-muted-foreground">Get staging settings and pending count</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">PUT</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging</code>
            </div>
            <p className="text-sm text-muted-foreground">Update staging settings (enable/disable)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes</code>
            </div>
            <p className="text-sm text-muted-foreground">List staged changes (filter by status)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/changes</code>
            </div>
            <p className="text-sm text-muted-foreground">Stage a new change</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/approve</code>
            </div>
            <p className="text-sm text-muted-foreground">Approve changes (bulk)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/reject</code>
            </div>
            <p className="text-sm text-muted-foreground">Reject changes (bulk)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/devices/{`{id}`}/staging/execute</code>
            </div>
            <p className="text-sm text-muted-foreground">Execute approved changes</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Best Practices</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Enable on production devices</strong> - Use staging for critical infrastructure</li>
          <li><strong>Review before executing</strong> - Check the JSON data before approval</li>
          <li><strong>Use meaningful descriptions</strong> - Forms auto-generate descriptions, but you can add notes</li>
          <li><strong>Execute in batches</strong> - Group related changes and execute together</li>
          <li><strong>Check execution results</strong> - Review the history tab for any failures</li>
          <li><strong>Monitor system logs</strong> - Track staging activity for audit purposes</li>
        </ul>
      </div>
    </div>
  )
}
