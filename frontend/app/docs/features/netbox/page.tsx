export default function NetBoxPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">NetBox Integration</h1>
        <p className="text-xl text-muted-foreground">
          Import and sync devices from NetBox DCIM with automatic credential assignment.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground">
          rosctl integrates with <a href="https://netbox.dev" target="_blank" rel="noopener noreferrer" className="text-foreground underline">NetBox</a>,
          the open-source DCIM platform, allowing you to import devices automatically. NetBox devices are imported as
          pending devices and can be adopted with pre-configured default credentials.
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Automatic Sync</div>
            <p className="text-sm text-muted-foreground">
              Background scheduler syncs devices at configurable intervals (default: 30 minutes).
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Device Filtering</div>
            <p className="text-sm text-muted-foreground">
              Filter devices by status (e.g., &quot;active&quot;) and platform (e.g., &quot;mikrotik&quot;).
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Default Credentials</div>
            <p className="text-sm text-muted-foreground">
              Configure default API and SSH credentials to be applied when adopting devices.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Site Mapping</div>
            <p className="text-sm text-muted-foreground">
              NetBox site names are automatically mapped to rosctl sites (created if needed).
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Configuration</h2>
        <p className="text-muted-foreground">
          Configure NetBox integration in <strong>Settings &rarr; NetBox Integration</strong>:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Enable NetBox Integration</strong> - Turn on/off the NetBox sync feature</li>
          <li><strong>NetBox URL</strong> - Your NetBox instance URL (e.g., https://netbox.example.com)</li>
          <li><strong>API Token</strong> - NetBox API token with read access to devices</li>
          <li><strong>Status Filter</strong> - Comma-separated device statuses to import (e.g., &quot;active,staged&quot;)</li>
          <li><strong>Platform Filter</strong> - Optional platform name filter (e.g., &quot;mikrotik&quot;)</li>
          <li><strong>Sync Interval</strong> - Minutes between automatic syncs (default: 30)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Default Credentials</h2>
        <p className="text-muted-foreground">
          When a NetBox device is adopted, rosctl can automatically assign credentials:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Default API Credential</strong> - Saved credential set for RouterOS API access</li>
          <li><strong>Default SSH Credential</strong> - Saved credential set for SSH terminal access</li>
          <li><strong>SNMP Enabled</strong> - Enable SNMP monitoring on adopted devices</li>
          <li><strong>Terminal Enabled</strong> - Enable SSH terminal access on adopted devices</li>
        </ul>
        <p className="text-muted-foreground">
          <strong>Tip:</strong> Create credential sets in Settings &rarr; Saved Credentials before configuring NetBox defaults.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Field Mapping</h2>
        <p className="text-muted-foreground">
          The following NetBox fields are imported:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border border-border rounded-lg">
            <thead>
              <tr className="border-b border-border bg-secondary">
                <th className="text-left p-3">NetBox Field</th>
                <th className="text-left p-3">rosctl Field</th>
              </tr>
            </thead>
            <tbody className="text-muted-foreground">
              <tr className="border-b border-border">
                <td className="p-3">name</td>
                <td className="p-3">Device name / identity</td>
              </tr>
              <tr className="border-b border-border">
                <td className="p-3">device_type.display</td>
                <td className="p-3">Board model</td>
              </tr>
              <tr className="border-b border-border">
                <td className="p-3">primary_ip.address</td>
                <td className="p-3">Host IP address</td>
              </tr>
              <tr className="border-b border-border">
                <td className="p-3">site.name</td>
                <td className="p-3">Site assignment</td>
              </tr>
              <tr className="border-b border-border">
                <td className="p-3">location.name</td>
                <td className="p-3">Location (rack/room)</td>
              </tr>
              <tr>
                <td className="p-3">platform.name</td>
                <td className="p-3">Platform (for filtering)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Adoption Flow</h2>
        <p className="text-muted-foreground">
          NetBox devices follow a similar flow to agent devices:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>NetBox scheduler fetches devices matching your filters</li>
          <li>Devices appear on the <strong>Enrollment</strong> page with a purple &quot;NetBox&quot; badge</li>
          <li>Click <strong>Adopt</strong> to create the device with default credentials</li>
          <li>rosctl connects to the device to fetch version, board, and identity</li>
          <li>Device appears in your fleet as a direct-mode device</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Manual Sync</h2>
        <p className="text-muted-foreground">
          To trigger an immediate sync:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Go to <strong>Settings &rarr; NetBox Integration</strong></li>
          <li>Click the <strong>Fetch Now</strong> button</li>
          <li>A toast notification shows the sync result</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Test Connection</h2>
        <p className="text-muted-foreground">
          Before enabling the scheduler, verify your NetBox configuration:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Enter your NetBox URL and API token</li>
          <li>Click <strong>Test Connection</strong></li>
          <li>A successful test shows the NetBox version</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">NetBox API Token</h2>
        <p className="text-muted-foreground">
          Create a read-only API token in NetBox:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>In NetBox, go to <strong>Admin &rarr; API Tokens</strong></li>
          <li>Click <strong>Add</strong></li>
          <li>Select a user and set appropriate permissions (read access to dcim.device)</li>
          <li>Copy the generated token to rosctl settings</li>
        </ol>
        <p className="text-muted-foreground">
          <strong>Note:</strong> The token is encrypted at rest in rosctl&apos;s database.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Requirements</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>NetBox 3.0+ (tested with 3.x and 4.x)</li>
          <li>Devices in NetBox must have a primary IP assigned</li>
          <li>API token with read access to devices</li>
          <li>Network connectivity between rosctl and NetBox</li>
        </ul>
      </div>
    </div>
  )
}
