export default function MonitoringPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Monitoring</h1>
        <p className="text-xl text-muted-foreground">
          Track device health and performance metrics with background health checks.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Background Health Checks</h2>
        <p className="text-muted-foreground">
          rosctl automatically monitors device health in the background:
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">SNMP Monitoring</div>
            <p className="text-sm text-muted-foreground">
              For direct-mode devices, rosctl can use SNMP to check device status without maintaining API connections.
              Configure globally in Settings or per-device.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Agent Timeout Detection</div>
            <p className="text-sm text-muted-foreground">
              For agent-mode devices, rosctl monitors heartbeat timestamps and marks devices offline if no heartbeat is received within the configured threshold.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Configuring Health Checks</h2>
        <p className="text-muted-foreground">
          Configure health check settings in <strong>Settings → SNMP Health Checks</strong>:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>Enable SNMP Health Checks</strong> - Turn on/off SNMP monitoring globally</li>
          <li><strong>SNMP Version</strong> - v1 or v2c (v2c recommended)</li>
          <li><strong>Community String</strong> - SNMP community for read access (default: public)</li>
          <li><strong>Health Check Interval</strong> - How often to check devices (default: 5 minutes)</li>
          <li><strong>Agent Timeout Threshold</strong> - Mark agent devices offline after this many minutes (default: 2)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Per-Device SNMP Settings</h2>
        <p className="text-muted-foreground">
          Override global SNMP settings for individual devices:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Open the Edit Device dialog for the device</li>
          <li>Enable &quot;SNMP Monitoring&quot;</li>
          <li>Optionally check &quot;Use custom SNMP settings&quot;</li>
          <li>Configure device-specific version, community string, and port</li>
        </ol>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">System Metrics</h2>
        <p className="text-muted-foreground">
          rosctl monitors key system metrics in real-time:
        </p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">CPU Usage</div>
            <p className="text-sm text-muted-foreground">Processor load percentage</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Memory</div>
            <p className="text-sm text-muted-foreground">RAM usage and availability</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Disk</div>
            <p className="text-sm text-muted-foreground">Storage space utilization</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Uptime</div>
            <p className="text-sm text-muted-foreground">Time since last reboot</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Interface Statistics</h2>
        <p className="text-muted-foreground">
          Monitor network interface performance:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>TX/RX bytes and packets</li>
          <li>Error counts and drops</li>
          <li>Link speed and status</li>
          <li>Traffic graphs over time</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Device Health Status</h2>
        <p className="text-muted-foreground">
          The device list shows device health at a glance with a live &quot;Updated Xs ago&quot; indicator:
        </p>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-foreground rounded-full"></span>
            <span className="text-muted-foreground">Online - Device is reachable and responding</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-muted-foreground rounded-full"></span>
            <span className="text-muted-foreground">Unknown - Status hasn&apos;t been checked yet</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-border rounded-full"></span>
            <span className="text-muted-foreground">Offline - Unable to reach device or agent heartbeat timed out</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">RouterOS SNMP Setup</h2>
        <p className="text-muted-foreground">
          To enable SNMP monitoring on your RouterOS devices:
        </p>
        <pre className="bg-secondary p-4 rounded-lg text-sm font-mono overflow-x-auto">{`# Enable SNMP with read-only community
/snmp/set enabled=yes
/snmp/community/set 0 name=public read-access=yes write-access=no

# Optional: Restrict to controller IP only
/snmp/community/set 0 addresses=<controller-ip>/32`}</pre>
      </div>
    </div>
  )
}
