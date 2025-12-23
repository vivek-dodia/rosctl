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
          rosctl provides a full-featured terminal emulator for each device. Access it from the
          device detail page under the <strong>Tools</strong> menu. Commands are executed via
          the RouterOS API and output is streamed back in real-time.
        </p>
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
