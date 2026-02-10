export default function ApiAuthPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Authentication</h1>
        <p className="text-xl text-muted-foreground">
          Authenticate with the rosctl API.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Login</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">POST</span>
            <code className="text-sm font-mono">/api/v1/auth/login</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Authenticate and receive an access token.
          </p>
          <div className="space-y-3">
            <div>
              <div className="text-sm font-medium mb-1">Request Body</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono">{`{
  "username": "string",
  "password": "string"
}`}</pre>
            </div>
            <div>
              <div className="text-sm font-medium mb-1">Response</div>
              <pre className="bg-secondary p-3 rounded text-sm font-mono">{`{
  "access_token": "eyJhbG...",
  "token_type": "bearer",
  "user": {
    "id": 1,
    "uuid": "a1b2c3d4-...",
    "username": "admin",
    "email": "admin@rosctl.local",
    "role": "superuser",
    "is_active": true,
    "permission_set_id": 1,
    "permission_set": {
      "id": 1,
      "name": "Superuser"
    },
    "created_at": "2024-01-01T00:00:00Z",
    "updated_at": "2024-01-01T00:00:00Z"
  }
}`}</pre>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Get Current User</h2>
        <div className="p-4 border border-border rounded-lg">
          <div className="flex items-center gap-2 mb-3">
            <span className="px-2 py-0.5 bg-secondary text-foreground text-xs font-mono rounded">GET</span>
            <code className="text-sm font-mono">/api/v1/users/me</code>
          </div>
          <p className="text-sm text-muted-foreground mb-3">
            Get the currently authenticated user's information.
          </p>
          <div>
            <div className="text-sm font-medium mb-1">Response</div>
            <pre className="bg-secondary p-3 rounded text-sm font-mono">{`{
  "id": 1,
  "uuid": "a1b2c3d4-...",
  "username": "admin",
  "email": "admin@rosctl.local",
  "role": "superuser",
  "is_active": true,
  "permission_set_id": 1,
  "permission_set": {
    "id": 1,
    "name": "Superuser"
  },
  "created_at": "2024-01-01T00:00:00Z",
  "updated_at": "2024-01-01T00:00:00Z"
}`}</pre>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">User Roles</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">superuser</div>
            <p className="text-sm text-muted-foreground">Full access to all features and user management</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">admin</div>
            <p className="text-sm text-muted-foreground">Device management, cannot manage users</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">viewer</div>
            <p className="text-sm text-muted-foreground">Read-only access to devices</p>
          </div>
        </div>
      </div>
    </div>
  )
}
