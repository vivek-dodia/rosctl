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
          From the Devices page, click <strong>Add Device</strong> and choose a connection mode:
        </p>
        <div className="space-y-3 ml-4">
          <div>
            <div className="font-medium text-sm">Direct API (recommended for getting started)</div>
            <ul className="list-disc list-inside space-y-1 text-muted-foreground text-sm mt-1">
              <li><strong>Host</strong> - IP address or hostname of your RouterOS device</li>
              <li><strong>API Credentials</strong> - Select a saved credential set or enter username/password manually</li>
              <li><strong>SSH Terminal</strong> (optional) - Enable browser-based terminal access</li>
            </ul>
          </div>
          <div>
            <div className="font-medium text-sm">MQTT Agent / Container Agent</div>
            <p className="text-sm text-muted-foreground mt-1">
              For devices behind NAT/CGNAT, use the enrollment flow: generate a RouterOS script,
              paste it on the device, then adopt from the Enrollment page.
            </p>
          </div>
        </div>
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
          <li><strong>Section Overviews</strong> - Summary dashboards for Interfaces, IP, Firewall, Routing, VPN, Switch, Hotspot, and Tools</li>
          <li><strong>Terminal</strong> - Browser-based SSH terminal (Direct and Container Agent modes)</li>
          <li><strong>Backups</strong> - Export and manage RouterOS configuration backups</li>
          <li><strong>Staging</strong> - Stage configuration changes for review before applying</li>
          <li><strong>Neighbors</strong> - Interactive topology view of discovered LLDP/CDP neighbors</li>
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
