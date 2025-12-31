export default function MonitoringPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Monitoring</h1>
        <p className="text-xl text-muted-foreground">
          Track device health and performance metrics.
        </p>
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
        <h2 className="text-2xl font-semibold tracking-tight">Device Health</h2>
        <p className="text-muted-foreground">
          The device list shows device health at a glance:
        </p>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-green-500 rounded-full"></span>
            <span className="text-muted-foreground">Healthy - All metrics within normal range</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-yellow-500 rounded-full"></span>
            <span className="text-muted-foreground">Warning - High resource usage detected</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-red-500 rounded-full"></span>
            <span className="text-muted-foreground">Critical - Immediate attention required</span>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Alerts</h2>
        <p className="text-muted-foreground">
          Configure alerts for important events:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Device goes offline</li>
          <li>CPU/memory exceeds threshold</li>
          <li>Interface errors detected</li>
          <li>Configuration changes</li>
        </ul>
      </div>
    </div>
  )
}
