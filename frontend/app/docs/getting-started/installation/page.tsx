export default function InstallationPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Installation</h1>
        <p className="text-xl text-muted-foreground">
          Get rosctl up and running with Docker Compose.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Prerequisites</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Docker and Docker Compose installed</li>
          <li>At least 2GB of available RAM</li>
          <li>Network access to your RouterOS devices</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Quick Install</h2>
        <p className="text-muted-foreground">Clone the repository and start the services:</p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# Clone the repository
git clone https://github.com/vivek-dodia/rosctl.git
cd rosctl

# Start all services
docker compose up -d`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Services</h2>
        <p className="text-muted-foreground">
          rosctl runs the following services:
        </p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Frontend</div>
            <p className="text-sm text-muted-foreground">Next.js web interface on port 3200</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Backend</div>
            <p className="text-sm text-muted-foreground">FastAPI server on port 8000</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Database</div>
            <p className="text-sm text-muted-foreground">PostgreSQL for persistent storage</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">MQTT Broker</div>
            <p className="text-sm text-muted-foreground">NanoMQ for device communication</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Production Deployment</h2>
        <p className="text-muted-foreground">
          For production or remote deployments, create a <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">docker-compose.override.yml</code> file
          to override environment variables without modifying the tracked <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">docker-compose.yml</code>.
          Docker Compose automatically merges the override file, and it is already gitignored.
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# docker-compose.override.yml
services:
  backend:
    environment:
      CORS_ORIGINS: http://localhost:3200,https://your-domain.com
      ADMIN_PASSWORD: "your-secure-password"

  frontend:
    environment:
      NEXT_PUBLIC_API_URL: https://your-domain.com/api/v1`}</code>
        </pre>
        <p className="text-muted-foreground mt-2">
          This keeps the main <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">docker-compose.yml</code> clean for development
          while allowing host-specific configuration. If you are placing rosctl behind a reverse proxy (e.g. nginx),
          make sure to proxy both the frontend (<code className="bg-secondary px-1.5 py-0.5 rounded text-sm">/</code>) and
          backend API (<code className="bg-secondary px-1.5 py-0.5 rounded text-sm">/api/</code>) under the same domain
          to avoid CORS and mixed-content issues.
        </p>
        <p className="text-muted-foreground mt-2">
          To update after new releases, the override file persists across pulls:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`git pull
docker compose pull
docker compose up -d`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Default Credentials</h2>
        <p className="text-muted-foreground">
          On first startup, rosctl creates a default <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">admin</code> superuser account.
          The password is determined by:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>The <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">ADMIN_PASSWORD</code> environment variable in <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">docker-compose.yml</code> (if set)</li>
          <li>Otherwise, a secure random password is auto-generated and printed to the backend console logs</li>
        </ul>
        <p className="text-muted-foreground mt-2">
          To view the auto-generated password:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`docker compose logs backend | grep "Password:"`}</code>
        </pre>
        <p className="text-muted-foreground mt-2">
          To set a custom password, add or edit the <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">ADMIN_PASSWORD</code> environment
          variable in your <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">docker-compose.yml</code> under the backend service, then recreate the stack.
        </p>
      </div>
    </div>
  )
}
