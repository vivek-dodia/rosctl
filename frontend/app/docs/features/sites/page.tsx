export default function SitesPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Sites</h1>
        <p className="text-xl text-muted-foreground">
          Organize devices by location with site-based grouping.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground leading-7">
          Sites allow you to organize your RouterOS devices by physical location or logical grouping.
          Each site can have a name, description, and location. Devices can be assigned to sites
          for easier filtering and management across your fleet.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Managing Sites</h2>
        <p className="text-muted-foreground">
          Navigate to the <strong>Sites</strong> page from the sidebar to manage your sites.
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Creating a Site</div>
            <p className="text-sm text-muted-foreground mt-1">
              Click <strong>Add Site</strong> and provide a name, optional location, and description.
              Site names must be unique across your organization.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Editing a Site</div>
            <p className="text-sm text-muted-foreground mt-1">
              Click the edit icon next to any site to update its name, location, or description.
              Changes take effect immediately.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Deleting a Site</div>
            <p className="text-sm text-muted-foreground mt-1">
              Click the delete icon to remove a site. Devices assigned to the site will be
              unassigned but not deleted.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Assigning Devices to Sites</h2>
        <p className="text-muted-foreground leading-7">
          Devices can be assigned to sites when adding or editing them:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Add Device</strong> - Select a site from the dropdown in the add device dialog</li>
          <li><strong>Edit Device</strong> - Change the site assignment from the device edit dialog</li>
          <li><strong>No Site</strong> - Select &quot;No site&quot; to remove a device from its current site</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Filtering by Site</h2>
        <p className="text-muted-foreground leading-7">
          The Devices page includes a site filter in the toolbar. Click the site dropdown to
          filter devices by a specific site. The dropdown shows each site name along with its
          device count for quick reference.
        </p>
        <div className="p-4 bg-muted/50 border border-border rounded-lg">
          <p className="text-sm text-muted-foreground">
            <strong>Tip:</strong> Combine site filtering with status and search filters for
            precise device discovery across large deployments.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Site Properties</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-2 font-medium">Property</th>
                <th className="text-left py-2 font-medium">Description</th>
                <th className="text-left py-2 font-medium">Required</th>
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              <tr className="border-b border-border">
                <td className="py-2"><code className="text-foreground">name</code></td>
                <td className="py-2">Unique identifier for the site (max 100 chars)</td>
                <td className="py-2">Yes</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-2"><code className="text-foreground">location</code></td>
                <td className="py-2">Physical location or address (max 255 chars)</td>
                <td className="py-2">No</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-2"><code className="text-foreground">description</code></td>
                <td className="py-2">Additional notes about the site (max 500 chars)</td>
                <td className="py-2">No</td>
              </tr>
              <tr className="border-b border-border">
                <td className="py-2"><code className="text-foreground">device_count</code></td>
                <td className="py-2">Number of devices assigned (read-only)</td>
                <td className="py-2">-</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Permissions</h2>
        <p className="text-muted-foreground leading-7">
          Site management requires admin or superuser role:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Viewer</strong> - Can view sites and filter devices by site</li>
          <li><strong>Admin</strong> - Can create, edit, and delete sites</li>
          <li><strong>Superuser</strong> - Full access to all site operations</li>
        </ul>
      </div>
    </div>
  )
}
