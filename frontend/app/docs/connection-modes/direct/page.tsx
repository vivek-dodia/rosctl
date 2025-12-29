export default function DirectModePage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Direct Mode</h1>
        <p className="text-xl text-muted-foreground">
          Connect directly to the RouterOS API over your network.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How It Works</h2>
        <p className="text-muted-foreground leading-7">
          Direct mode establishes a TCP connection to the RouterOS API service running on your device.
          This is the simplest and fastest connection method, ideal when rosctl has direct network
          access to your RouterBoards.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Requirements</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Network connectivity between rosctl and the RouterBoard</li>
          <li>API service enabled on RouterOS (port 8728 or 8729 for SSL)</li>
          <li>Firewall rules allowing API access</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">RouterOS Setup</h2>
        <p className="text-muted-foreground">Enable the API service on your RouterBoard:</p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# Enable API service
/ip service set api disabled=no port=8728

# Enable API-SSL for encrypted connections
/ip service set api-ssl disabled=no port=8729

# Restrict access to specific IP (recommended)
/ip service set api address=192.168.1.0/24`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Adding a Direct Device</h2>
        <p className="text-muted-foreground">When adding a device, configure:</p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Host</div>
            <p className="text-sm text-muted-foreground">IP address or hostname of the RouterBoard</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Port</div>
            <p className="text-sm text-muted-foreground">8728 for API, 8729 for API-SSL</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Use SSL</div>
            <p className="text-sm text-muted-foreground">Enable for encrypted connections (recommended)</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Terminal & Backup Access</h2>
        <p className="text-muted-foreground leading-7">
          Direct mode supports SSH terminal access and configuration backups. Both features require
          SSH to be enabled on the device. The rosctl server connects directly to the device&apos;s SSH port.
        </p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# Enable SSH service (required for Terminal and Backups)
/ip service set ssh disabled=no port=22

# Restrict access (recommended)
/ip service set ssh address=192.168.1.0/24`}</code>
        </pre>
        <div className="p-4 bg-muted/50 border border-border rounded-lg mt-4">
          <p className="text-sm text-muted-foreground">
            <strong>Note:</strong> Configuration backups use SSH to run the <code className="px-1 py-0.5 bg-muted rounded text-xs">/export</code> command,
            which is only available via CLI. If SSH credentials are not configured separately, API credentials are used for SSH access.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Best Practices</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Use API-SSL for encrypted communication</li>
          <li>Restrict API access to rosctl server IP only</li>
          <li>Create a dedicated API user with limited permissions</li>
          <li>Use strong passwords for API accounts</li>
        </ul>
      </div>
    </div>
  )
}
