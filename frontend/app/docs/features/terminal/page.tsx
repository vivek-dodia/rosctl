export default function TerminalPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Terminal Access</h1>
        <p className="text-xl text-muted-foreground">
          Execute RouterOS commands directly from the web interface.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Web Terminal</h2>
        <p className="text-muted-foreground leading-7">
          rosctl provides a full-featured SSH terminal emulator for each device. Access it from the
          device detail page under the <strong>Terminal</strong> tab. The terminal connects via SSH
          and provides a true interactive shell experience with full PTY support.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Connection Modes</h2>
        <p className="text-muted-foreground leading-7">
          Terminal access works differently depending on your device&apos;s connection mode:
        </p>
        <div className="grid gap-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Direct Mode</div>
            <p className="text-sm text-muted-foreground">
              rosctl connects directly to the device via SSH. Requires SSH port to be accessible
              from the rosctl server.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Container Agent Mode</div>
            <p className="text-sm text-muted-foreground">
              The agent proxies SSH connections locally on the RouterOS device. Works for devices
              behind NAT or firewalls - no inbound ports required.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-muted-foreground">MQTT Mode</div>
            <p className="text-sm text-muted-foreground">
              Terminal access is not available in MQTT mode. Consider using Container Agent mode
              for devices that need terminal access behind NAT.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Features</h2>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Full RouterOS CLI support</li>
          <li>Command history (up/down arrows)</li>
          <li>Copy/paste support</li>
          <li>Scrollback buffer</li>
          <li>Dark and light theme support</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Example Commands</h2>
        <pre className="bg-secondary p-4 rounded-lg overflow-x-auto">
          <code className="text-sm font-mono">{`# View system resources
/system resource print

# List interfaces
/interface print

# Check active connections
/ip firewall connection print

# View logs
/log print

# Ping a host
/ping 8.8.8.8 count=4`}</code>
        </pre>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Security</h2>
        <p className="text-muted-foreground">
          Terminal access requires appropriate user permissions in rosctl. Commands are logged
          for audit purposes. The connection uses the same authentication as your device credentials.
        </p>
      </div>
    </div>
  )
}
