export default function ApiSitesPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Sites API</h1>
        <p className="text-xl text-muted-foreground">
          Manage sites for device organization.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">List Sites</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/sites</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Returns all sites with device counts.</p>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "sites": [
    {
      "id": 1,
      "name": "Main Office",
      "description": "Headquarters location",
      "location": "New York, NY",
      "device_count": 5,
      "created_at": "2024-01-15T10:30:00Z",
      "updated_at": "2024-01-15T10:30:00Z"
    }
  ],
  "total": 1
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Create Site</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-blue-500/20 text-blue-400 text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/sites</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Create a new site. Requires admin role.</p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Request Body</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "name": "Main Office",
  "description": "Headquarters location",
  "location": "New York, NY"
}`}</pre>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Response</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "id": 1,
  "name": "Main Office",
  "description": "Headquarters location",
  "location": "New York, NY",
  "device_count": 0,
  "created_at": "2024-01-15T10:30:00Z",
  "updated_at": "2024-01-15T10:30:00Z"
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Site</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/sites/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground">Get detailed information about a specific site.</p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Update Site</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-orange-500/20 text-orange-400 text-xs font-mono rounded">PUT</span>
            <code className="text-sm font-mono">/api/v1/sites/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">Update site details. Requires admin role.</p>
          <div>
            <div className="text-sm font-medium mb-1">Request Body</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`{
  "name": "Updated Name",
  "description": "Updated description",
  "location": "Updated location"
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Delete Site</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-red-500/20 text-red-400 text-xs font-mono rounded">DELETE</span>
            <code className="text-sm font-mono">/api/v1/sites/{`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Remove a site. Requires admin role. Devices assigned to this site will have their
            <code className="mx-1 px-1 bg-secondary rounded">site_id</code> set to null.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Filtering Devices by Site</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/devices?site_id={`{id}`}</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Use the <code className="px-1 bg-secondary rounded">site_id</code> query parameter to filter devices by site.
          </p>
          <div>
            <div className="text-sm font-medium mb-1">Example</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono overflow-x-auto">{`GET /api/v1/devices?site_id=1

Response:
{
  "devices": [
    {
      "id": 1,
      "name": "Office Router",
      "site_id": 1,
      "site_name": "Main Office",
      ...
    }
  ],
  "total": 1
}`}</pre>
          </div>
        </div>
      </div>
    </div>
  )
}
