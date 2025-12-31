export default function QuickStartPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Quick Start</h1>
        <p className="text-xl text-muted-foreground">
          Add your first RouterBoard device in minutes.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Step 1: Log In</h2>
        <p className="text-muted-foreground">
          Navigate to <code className="bg-secondary px-1.5 py-0.5 rounded text-sm">http://localhost:3200</code> and
          log in with your credentials. If this is a fresh install, use the default superuser account.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Step 2: Add a Device</h2>
        <p className="text-muted-foreground">
          From the Devices page, click the <strong>Add Device</strong> button and fill in:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground ml-4">
          <li><strong>Name</strong> - A friendly name for the device</li>
          <li><strong>Host</strong> - IP address or hostname</li>
          <li><strong>Port</strong> - API port (default: 8728)</li>
          <li><strong>Username</strong> - RouterOS admin username</li>
          <li><strong>Password</strong> - RouterOS admin password</li>
          <li><strong>Connection Mode</strong> - Direct, MQTT, or Container</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Step 3: Connect</h2>
        <p className="text-muted-foreground">
          Click <strong>Save</strong> and rosctl will attempt to connect to your device.
          Once connected, you'll see the device status turn green.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Step 4: Explore</h2>
        <p className="text-muted-foreground">
          Click on the device to view:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground ml-4">
          <li><strong>System Overview</strong> - CPU, memory, uptime, and version info</li>
          <li><strong>Interfaces</strong> - Network interface status and traffic</li>
          <li><strong>Wireless</strong> - WiFi configuration and clients</li>
          <li><strong>Terminal</strong> - Execute commands directly</li>
          <li><strong>Tools</strong> - Ping, traceroute, bandwidth test</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">RouterOS API Setup</h2>
        <p className="text-muted-foreground">
          Make sure the API service is enabled on your RouterOS device:
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`/ip service set api disabled=no
/ip service set api-ssl disabled=no`}</code>
        </pre>
        <p className="text-sm text-muted-foreground">
          For Direct mode, ensure the API port (8728) is accessible from the rosctl server.
        </p>
      </div>
    </div>
  )
}
