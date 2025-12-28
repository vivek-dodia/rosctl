export default function MqttModePage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">MQTT Mode</h1>
        <p className="text-xl text-muted-foreground">
          Connect devices behind NAT using MQTT pub/sub messaging.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How It Works</h2>
        <p className="text-muted-foreground leading-7">
          MQTT mode uses RouterOS's built-in MQTT client (available in v7+) to establish outbound
          connections to the rosctl MQTT broker. This allows devices behind NAT or firewalls to
          communicate without requiring inbound port forwarding.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Requirements</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>RouterOS 7.0 or higher</li>
          <li>Outbound internet access from the RouterBoard</li>
          <li>MQTT broker accessible (included with rosctl)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">RouterOS Setup</h2>
        <p className="text-muted-foreground">Configure MQTT on your RouterBoard:</p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# Add MQTT broker
/iot mqtt brokers add name=rosctl \\
  address=your-rosctl-server.com \\
  port=1883 \\
  username=device-id \\
  password=device-secret

# Publish system info periodically
/system scheduler add name=mqtt-publish \\
  interval=1m \\
  on-event="/iot mqtt publish broker=rosctl \\
    topic=rosctl/device-id/status \\
    message=[/system resource print as-value]"`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Topic Structure</h2>
        <p className="text-muted-foreground">rosctl uses the following MQTT topics:</p>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-mono text-sm">rosctl/{`{device-id}`}/status</div>
            <p className="text-sm text-muted-foreground mt-1">Device publishes status updates</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-mono text-sm">rosctl/{`{device-id}`}/command</div>
            <p className="text-sm text-muted-foreground mt-1">Server sends commands to device</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-mono text-sm">rosctl/{`{device-id}`}/response</div>
            <p className="text-sm text-muted-foreground mt-1">Device sends command responses</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Enrollment</h2>
        <p className="text-muted-foreground">
          Use the Enrollment page in rosctl to generate device credentials and setup scripts.
          Each device gets a unique ID and secret for MQTT authentication.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Limitations</h2>
        <p className="text-muted-foreground leading-7">
          MQTT mode has some limitations compared to Direct and Container Agent modes:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li><strong>No terminal access</strong> - SSH terminal is not available</li>
          <li><strong>Polling latency</strong> - Commands have 3-5 second latency due to HTTP polling</li>
          <li><strong>No streaming output</strong> - Long-running commands may timeout</li>
          <li><strong>Limited error handling</strong> - RouterOS scripting constraints</li>
        </ul>
        <div className="p-4 bg-secondary/50 rounded-lg border border-border mt-4">
          <p className="text-sm text-muted-foreground">
            <strong>Need terminal access?</strong> Consider using Container Agent mode instead.
            It provides full terminal support while still working behind NAT/firewalls.
          </p>
        </div>
      </div>
    </div>
  )
}
