export default function PermissionsPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Roles & Permissions</h1>
        <p className="text-xl text-muted-foreground">
          Control access with roles and granular permission sets.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">User Roles</h2>
        <p className="text-muted-foreground leading-7">
          Every user is assigned one of three roles that determine their base level of access:
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Superuser</div>
            <p className="text-sm text-muted-foreground">
              Full access to everything. Manage users, approve staged changes, configure system settings,
              manage permission sets, and perform all device operations. Only superusers can approve,
              reject, and execute staged changes.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Admin</div>
            <p className="text-sm text-muted-foreground">
              Manage devices, execute commands, create backups, reboot/shutdown devices. Cannot manage
              users, system settings, or permission sets.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Viewer</div>
            <p className="text-sm text-muted-foreground">
              Read-only access. Can view device information, browse configurations, and see system logs.
              Cannot make any modifications unless granted specific permissions via a permission set.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Permission Sets</h2>
        <p className="text-muted-foreground leading-7">
          Permission sets provide granular, action-based permissions beyond the base role. They allow
          granting specific write capabilities to users who would otherwise only have viewer access.
          Superusers can create and manage permission sets in <strong>Settings</strong>.
        </p>
        <p className="text-muted-foreground leading-7">
          When a user has a permission set assigned, the granted actions are added to their role
          permissions. For example, a viewer with the &quot;CX Tech&quot; permission set can edit PVID
          and interface comments, while still being unable to create VLANs or modify firewall rules.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How Permission Sets Work</h2>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>A superuser creates a permission set with a name, description, and list of allowed actions</li>
          <li>The permission set is assigned to a user in the user management section</li>
          <li>The user gains the ability to perform only the specified write actions</li>
          <li>When staging is enabled, these actions are staged for superuser approval rather than applied immediately</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Pre-configured Permission Sets</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Superuser</div>
            <p className="text-sm text-muted-foreground mb-2">All available actions. Automatically assigned to superuser role users.</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">CX Tech</div>
            <p className="text-sm text-muted-foreground mb-2">
              Designed for network technicians who need limited write access:
            </p>
            <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground ml-2">
              <li><code className="bg-secondary px-1 rounded">bridge-ports:write</code> - Change PVID on bridge ports</li>
              <li><code className="bg-secondary px-1 rounded">interfaces:write</code> - Edit interface comments</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Available Permission Actions</h2>
        <p className="text-muted-foreground leading-7">
          Permission actions are organized by category. Each action controls write access
          to a specific RouterOS resource or feature. The full list of available actions can be
          retrieved via the API at <code className="bg-secondary px-1 rounded">/api/v1/permission-sets/actions</code>.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">Network</div>
            <p className="text-xs text-muted-foreground">VLANs, bonding, bridges, bridge ports, bridge VLANs, interface lists, tunnels</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">IP & Routing</div>
            <p className="text-xs text-muted-foreground">ARP, addresses, pools, DHCP, DNS, routes, BGP, OSPF, services</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">Security</div>
            <p className="text-xs text-muted-foreground">Firewall (filter, NAT, mangle, raw, address lists), Layer 7, VPNs</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">Services</div>
            <p className="text-xs text-muted-foreground">Hotspot, proxies, SNMP, RADIUS, UPnP, User Manager</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">System</div>
            <p className="text-xs text-muted-foreground">Scheduler, scripts, certificates, logging, watchdog, containers, queues</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-sm">Special</div>
            <p className="text-xs text-muted-foreground">Terminal access, backups (create, delete, download, GitHub), system reboot, device edit/delete</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Staging Integration</h2>
        <p className="text-muted-foreground leading-7">
          Permission sets work hand-in-hand with the staging system. When a user with limited
          permissions makes a change (e.g., editing an interface comment), and staging is enabled
          on the device, the change is automatically staged for review. Only superusers can then
          approve and execute those staged changes.
        </p>
        <p className="text-muted-foreground leading-7">
          This creates a controlled workflow where technicians can propose changes to production
          devices while senior engineers review and approve them before execution.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">UI Behavior</h2>
        <p className="text-muted-foreground leading-7">
          The UI automatically adapts based on the user&apos;s effective permissions:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Write buttons and edit controls are hidden for users without the required permission</li>
          <li>Inline editing (PVID dropdowns, comment popovers) only appears for permitted users</li>
          <li>Settings and user management pages are restricted to superusers</li>
          <li>Staging approval/reject/execute buttons only appear for superusers</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">API Endpoints</h2>
        <p className="text-muted-foreground">
          Manage permission sets programmatically (superuser only):
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/permission-sets</code>
            </div>
            <p className="text-sm text-muted-foreground">List all permission sets</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
              <code className="text-sm font-mono">/api/v1/permission-sets</code>
            </div>
            <p className="text-sm text-muted-foreground">Create a new permission set</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">PATCH</span>
              <code className="text-sm font-mono">/api/v1/permission-sets/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Update a permission set (name, description, actions)</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">DELETE</span>
              <code className="text-sm font-mono">/api/v1/permission-sets/{`{id}`}</code>
            </div>
            <p className="text-sm text-muted-foreground">Delete a permission set</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="flex items-center gap-2 mb-2">
              <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
              <code className="text-sm font-mono">/api/v1/permission-sets/actions</code>
            </div>
            <p className="text-sm text-muted-foreground">List all available permission actions by category</p>
          </div>
        </div>
      </div>
    </div>
  )
}
