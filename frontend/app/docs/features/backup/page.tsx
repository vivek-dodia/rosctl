export default function BackupPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Configuration Backups</h1>
        <p className="text-xl text-muted-foreground">
          Create and manage RouterOS configuration backups with optional GitHub integration.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
        <p className="text-muted-foreground">
          rosctl creates configuration backups using the RouterOS <code className="px-1.5 py-0.5 bg-muted rounded text-sm">/export</code> command,
          which produces human-readable <code className="px-1.5 py-0.5 bg-muted rounded text-sm">.rsc</code> script files.
          These backups are stored in the database and can optionally be pushed to a GitHub repository for version control.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">How It Works</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Direct API Mode</div>
            <p className="text-sm text-muted-foreground mt-1">
              rosctl connects to the device via SSH (port 22) to run the <code className="px-1 py-0.5 bg-muted rounded text-xs">/export</code> command.
              Uses SSH credentials if configured, otherwise falls back to API credentials.
            </p>
            <p className="text-sm text-muted-foreground mt-2">
              <strong>Requirement:</strong> SSH must be enabled on the RouterOS device.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Container Agent Mode</div>
            <p className="text-sm text-muted-foreground mt-1">
              The agent running inside RouterOS handles the backup internally via SSH to localhost.
              No external SSH access required - the agent has internal access to RouterOS.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Creating Backups</h2>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Navigate to the device detail page</li>
          <li>Click on the <strong>Backups</strong> tab in the sidebar</li>
          <li>Click <strong>Create Backup</strong></li>
          <li>The backup will be created and stored in the database</li>
        </ol>
        <p className="text-sm text-muted-foreground mt-3">
          Each backup captures the full configuration including the RouterOS version at the time of backup.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Viewing Backups</h2>
        <p className="text-muted-foreground">
          Click any backup row to expand an inline viewer directly below it. The configuration is displayed
          with line numbers and syntax highlighting (comments dimmed, section paths bold).
        </p>
        <p className="text-muted-foreground">
          Click the same row again to collapse the viewer. The accordion-style layout lets you quickly
          compare different backup versions without navigating away from the list.
        </p>
        <div className="p-4 border border-border rounded-lg">
          <div className="font-medium">Viewer Toolbar</div>
          <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground mt-2">
            <li><strong>Copy</strong> - Copy the full configuration to clipboard</li>
            <li><strong>Download</strong> - Download as .rsc file</li>
            <li><strong>Push</strong> - Push to GitHub (if configured)</li>
          </ul>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Downloading Backups</h2>
        <p className="text-muted-foreground">
          Click the <strong>Download</strong> button in the row actions or expanded viewer to download the backup
          as a <code className="px-1.5 py-0.5 bg-muted rounded text-sm">.rsc</code> file.
          The filename includes the device identity and timestamp for easy identification.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">GitHub Integration</h2>
        <p className="text-muted-foreground">
          Enable GitHub integration to push backups to a Git repository for version control and history tracking.
        </p>
        <div className="space-y-3 mt-4">
          <h3 className="text-lg font-medium">Setup</h3>
          <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
            <li>Go to <strong>Settings</strong> in the main navigation</li>
            <li>Find the <strong>GitHub Integration</strong> section</li>
            <li>Enable the toggle</li>
            <li>Enter your GitHub repository (format: <code className="px-1 py-0.5 bg-muted rounded text-xs">owner/repo</code>)</li>
            <li>Enter a GitHub Personal Access Token with repo write permissions</li>
            <li>Click <strong>Test Connection</strong> to verify</li>
            <li>Save settings</li>
          </ol>
        </div>
        <div className="space-y-3 mt-4">
          <h3 className="text-lg font-medium">Pushing to GitHub</h3>
          <p className="text-muted-foreground">
            Once configured, a GitHub icon appears next to backups that haven&apos;t been pushed yet.
            Click the icon to push the backup to your repository. The backup will be stored at:
          </p>
          <pre className="p-3 bg-muted rounded-lg text-sm font-mono">
            backups/&#123;device-identity&#125;/&#123;timestamp&#125;.rsc
          </pre>
          <p className="text-sm text-muted-foreground mt-2">
            After pushing, the commit SHA is displayed next to the backup for reference.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">SSH Requirements</h2>
        <div className="p-4 bg-muted/50 border border-border rounded-lg">
          <p className="text-muted-foreground">
            <strong>Direct API Mode:</strong> SSH must be enabled on the RouterOS device for backups to work.
            The <code className="px-1 py-0.5 bg-muted rounded text-xs">/export</code> command is only available via CLI, not the RouterOS API.
          </p>
          <p className="text-muted-foreground mt-2">
            <strong>Credentials:</strong> If you configured separate SSH credentials when adding the device, those will be used.
            Otherwise, the API credentials are used for SSH access.
          </p>
          <p className="text-muted-foreground mt-2">
            <strong>Container Agent Mode:</strong> No external SSH access required - the agent handles backups internally.
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Troubleshooting</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-destructive">SSH connection failed</div>
            <p className="text-sm text-muted-foreground mt-1">
              Ensure SSH is enabled on the RouterOS device: <code className="px-1 py-0.5 bg-muted rounded text-xs">/ip/service/enable ssh</code>
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-destructive">SSH authentication failed</div>
            <p className="text-sm text-muted-foreground mt-1">
              Verify that the API user has SSH access permissions, or configure separate SSH credentials when editing the device.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium text-destructive">Empty configuration received</div>
            <p className="text-sm text-muted-foreground mt-1">
              This typically means SSH is disabled or the credentials don&apos;t have access.
              Check RouterOS logs for more details.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
