export default function BackupPage() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">Backup & Restore</h1>
        <p className="text-xl text-muted-foreground">
          Protect your configurations with automated backups.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Backup Types</h2>
        <div className="space-y-3">
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Binary Backup (.backup)</div>
            <p className="text-sm text-muted-foreground">
              Full system backup including passwords. Can only be restored on the same device.
            </p>
          </div>
          <div className="p-4 border border-border rounded-lg">
            <div className="font-medium">Export (.rsc)</div>
            <p className="text-sm text-muted-foreground">
              Script-based export. Human-readable and portable across devices.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Manual Backup</h2>
        <p className="text-muted-foreground">
          From the device detail page, navigate to <strong>Tools → Backup</strong> to create
          an on-demand backup. Choose the backup type and optionally encrypt with a password.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Scheduled Backups</h2>
        <p className="text-muted-foreground">
          Configure automatic backups on a schedule:
        </p>
        <ul className="list-disc list-inside space-y-2 text-muted-foreground">
          <li>Daily, weekly, or monthly schedules</li>
          <li>Retention policy (keep last N backups)</li>
          <li>Email notifications on success/failure</li>
        </ul>
      </div>

      <div className="space-y-4">
        <h2 className="text-2xl font-semibold tracking-tight">Restore</h2>
        <p className="text-muted-foreground">
          To restore a backup:
        </p>
        <ol className="list-decimal list-inside space-y-2 text-muted-foreground">
          <li>Go to device detail page → Tools → Backup</li>
          <li>Select a backup from the history</li>
          <li>Click <strong>Restore</strong></li>
          <li>Confirm the action (device will reboot)</li>
        </ol>
        <p className="text-sm text-muted-foreground mt-3">
          Note: Binary backups require the same device. Export files can be applied to any device.
        </p>
      </div>
    </div>
  )
}
