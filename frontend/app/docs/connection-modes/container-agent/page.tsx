export default function ContainerAgentPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Container Agent</h1>
        <p className="text-xl text-muted-foreground">
          Deploy a lightweight agent container directly on your RouterBoard.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How It Works</h2>
        <p className="text-muted-foreground leading-7">
          The Container Agent is a lightweight Go binary (~5MB) that runs as a Docker container on RouterOS 7.4+.
          It maintains a persistent WebSocket connection to the rosctl server, providing full bidirectional
          communication. Unlike the MQTT agent which uses one-way polling, the container agent receives
          commands instantly and streams real-time metrics back to the server. This is the most
          feature-rich option, supporting devices behind NAT with low latency and full terminal access.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Requirements</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>RouterOS 7.4 or higher</li>
          <li>Container package installed</li>
          <li>Sufficient storage (16MB+ free)</li>
          <li>ARM or ARM64 architecture (most RouterBoards)</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Installation</h2>
        <p className="text-muted-foreground">Enable containers and deploy the agent:</p>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# Enable container mode (requires reboot)
/system/device-mode/update container=yes

# After reboot, create a veth interface
/interface/veth add name=veth-rosctl address=172.17.0.2/24 gateway=172.17.0.1

# Add the container
/container/add remote-image=ghcr.io/vivek-dodia/rosctl-agent:latest \\
  interface=veth-rosctl \\
  envlist=rosctl-env \\
  root-dir=disk1/rosctl-agent

# Configure environment variables
/container/envs add name=rosctl-env key=ROSCTL_SERVER value=your-server.com
/container/envs add name=rosctl-env key=DEVICE_ID value=your-device-id
/container/envs add name=rosctl-env key=DEVICE_SECRET value=your-secret

# Start the container
/container/start 0`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Automated Setup</h2>
        <p className="text-muted-foreground">
          Use the Enrollment page to generate a complete setup script. The script handles:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Container package installation</li>
          <li>Network interface configuration</li>
          <li>Environment variable setup</li>
          <li>Container deployment and startup</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Agent Features</h2>
        <p className="text-muted-foreground">The container agent provides:</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Full API Access</div>
            <p className="text-sm text-muted-foreground">Complete RouterOS API functionality</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">SSH Terminal</div>
            <p className="text-sm text-muted-foreground">Browser-based terminal via agent proxy</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Config Backups</div>
            <p className="text-sm text-muted-foreground">Export configuration via internal SSH</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Auto-reconnect</div>
            <p className="text-sm text-muted-foreground">Handles network interruptions gracefully</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Low Overhead</div>
            <p className="text-sm text-muted-foreground">~5MB image, minimal CPU usage</p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">NAT Friendly</div>
            <p className="text-sm text-muted-foreground">Outbound WebSocket, no port forwarding needed</p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Terminal Access</h2>
        <p className="text-muted-foreground leading-7">
          The container agent proxies SSH connections from the rosctl server to the local RouterOS.
          This enables full terminal access even for devices behind NAT or firewalls. The setup
          script automatically configures SSH service permissions for the container network.
        </p>
        <div className="p-4 bg-secondary/50 rounded-lg border border-border">
          <p className="text-sm text-muted-foreground">
            <strong>How it works:</strong> When you open the Terminal tab, rosctl connects to the
            agent via WebSocket. The agent then establishes a local SSH connection to RouterOS
            and proxies the I/O back to your browser.
          </p>
        </div>
      </div>
    </div>
  )
}
