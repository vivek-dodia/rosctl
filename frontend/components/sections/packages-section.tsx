"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Package, Check, X, Download, ArrowUpCircle, CheckCircle, XCircle, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { api, FirmwareCheckResponse, PackageUpdateResponse } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { toast } from "@/hooks/use-toast"

interface PackageData {
  _index?: string
  name?: string
  version?: string
  build_time?: string
  scheduled?: string
  disabled?: string
}

interface PackagesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function PackagesSection({ deviceId }: PackagesSectionProps) {
  const [packages, setPackages] = useState<PackageData[]>([])
  const [firmwareUpdate, setFirmwareUpdate] = useState<FirmwareCheckResponse | null>(null)
  const [deviceUpdateInfo, setDeviceUpdateInfo] = useState<PackageUpdateResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Install dialog state
  const [installDialogOpen, setInstallDialogOpen] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [installing, setInstalling] = useState(false)
  const [installResult, setInstallResult] = useState<{ success: boolean; message: string } | null>(null)

  const fetchPackages = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/package/print")
      if (result.success && result.data) {
        const pkgs = result.data as PackageData[]
        setPackages(pkgs)

        // Check for RouterOS firmware updates
        const routerosPkg = pkgs.find(p => p.name === "routeros")
        if (routerosPkg?.version) {
          try {
            const check = await api.checkFirmwareUpdate(routerosPkg.version)
            setFirmwareUpdate(check)
          } catch {
            // Silently fail firmware check
          }
        }
      } else {
        setError(result.error || "Failed to fetch packages")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch packages")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
    onRefresh: () => fetchPackages(false),
  })

  useEffect(() => {
    fetchPackages(true)
  }, [fetchPackages])

  const checkForUpdates = async () => {
    setChecking(true)
    try {
      const result = await api.checkPackageUpdates(deviceId)
      setDeviceUpdateInfo(result)
      if (result.update_available) {
        toast({
          title: "Update Available",
          description: `Version ${result.latest_version} is available (current: ${result.installed_version})`,
        })
      } else {
        toast({
          title: "Up to Date",
          description: "All packages are up to date",
        })
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to check for updates",
        variant: "destructive",
      })
    } finally {
      setChecking(false)
    }
  }

  const handleInstall = async () => {
    if (confirmText.toLowerCase() !== "update") return

    setInstalling(true)
    setInstallResult(null)

    try {
      const response = await api.installPackageUpdates(deviceId)
      setInstallResult({
        success: response?.success ?? true,
        message: response?.message ?? "Update command sent. Device will download and install updates, then reboot.",
      })
      setInstallDialogOpen(false)
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Operation failed"
      // Connection errors during update often mean device is rebooting
      if (errorMsg.toLowerCase().includes("connection") || errorMsg.toLowerCase().includes("socket")) {
        setInstallResult({
          success: true,
          message: "Update command sent. Device is downloading and installing updates.",
        })
      } else {
        setInstallResult({ success: false, message: errorMsg })
      }
      setInstallDialogOpen(false)
    } finally {
      setInstalling(false)
      setConfirmText("")
    }
  }

  const openInstallDialog = () => {
    setConfirmText("")
    setInstallDialogOpen(true)
  }

  const isDisabled = (pkg: PackageData) => pkg.disabled === "true"
  const isScheduled = (pkg: PackageData) => pkg.scheduled === "true" || !!pkg.scheduled
  const isConfirmValid = confirmText.toLowerCase() === "update"

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchPackages(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Packages ({packages.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchPackages(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Update Status Card */}
      <div className="bg-card rounded-lg p-4">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg ${deviceUpdateInfo?.update_available ? "bg-primary/10" : "bg-secondary"}`}>
            <ArrowUpCircle className={`h-5 w-5 ${deviceUpdateInfo?.update_available ? "text-primary" : "text-muted-foreground"}`} />
          </div>
          <div className="flex-1">
            <div className="font-medium text-foreground">System Updates</div>
            {deviceUpdateInfo ? (
              <div className="text-sm text-muted-foreground mt-1">
                {deviceUpdateInfo.update_available ? (
                  <span>
                    Update available: <span className="text-primary font-medium">{deviceUpdateInfo.latest_version}</span>
                    {" "}(current: {deviceUpdateInfo.installed_version})
                    {deviceUpdateInfo.channel && <span className="ml-2 text-xs">({deviceUpdateInfo.channel} channel)</span>}
                  </span>
                ) : (
                  <span>All packages are up to date ({deviceUpdateInfo.installed_version})</span>
                )}
              </div>
            ) : (
              <div className="text-sm text-muted-foreground mt-1">
                Click "Check for Updates" to check for available updates
              </div>
            )}
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={checkForUpdates}
              disabled={checking}
            >
              {checking ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Checking...
                </>
              ) : (
                <>
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Check for Updates
                </>
              )}
            </Button>
            {deviceUpdateInfo?.update_available && (
              <Button
                size="sm"
                onClick={openInstallDialog}
                className="bg-foreground text-background hover:bg-foreground/90"
              >
                <Download className="h-4 w-4 mr-2" />
                Install Updates
              </Button>
            )}
          </div>
        </div>

        {/* Install result message */}
        {installResult && (
          <div className={`flex items-center gap-3 mt-4 p-3 rounded-lg ${installResult.success ? "bg-secondary/50" : "bg-destructive/10"}`}>
            {installResult.success ? (
              <CheckCircle className="h-5 w-5 text-foreground flex-shrink-0" />
            ) : (
              <XCircle className="h-5 w-5 text-destructive flex-shrink-0" />
            )}
            <p className={`text-sm ${installResult.success ? "text-foreground" : "text-destructive"}`}>
              {installResult.message}
            </p>
          </div>
        )}
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Package</th>
                <th className="p-4 text-left font-medium">Version</th>
                <th className="p-4 text-left font-medium">Build Time</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {packages.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-muted-foreground">
                    No packages found
                  </td>
                </tr>
              ) : (
                packages.map((pkg, idx) => (
                  <tr
                    key={`${pkg.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(pkg) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{pkg._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{pkg.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <code className="text-sm text-muted-foreground bg-secondary px-2 py-0.5 rounded">
                          {pkg.version || "-"}
                        </code>
                        {pkg.name === "routeros" && firmwareUpdate?.update_available && (
                          <a
                            href={firmwareUpdate.link || "https://mikrotik.com/download"}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                            title={`Update available: ${firmwareUpdate.latest_version}`}
                          >
                            <ArrowUpCircle className="h-3 w-3" />
                            {firmwareUpdate.latest_version}
                          </a>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{pkg.build_time || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2">
                        {isDisabled(pkg) ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            <X className="h-3 w-3" />
                            Disabled
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            <Check className="h-3 w-3" />
                            Active
                          </span>
                        )}
                        {isScheduled(pkg) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            <Download className="h-3 w-3" />
                            Scheduled
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Type-to-Confirm Install Dialog */}
      <Dialog open={installDialogOpen} onOpenChange={(open) => {
        if (!installing) {
          setInstallDialogOpen(open)
          if (!open) setConfirmText("")
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="h-5 w-5 text-muted-foreground" />
              Install Updates
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              This will download and install available updates. The device will automatically reboot after installation.
              All active connections will be dropped during the reboot.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="flex items-start gap-3 p-3 rounded-lg bg-secondary/50 border border-border">
              <AlertTriangle className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
              <div className="text-sm text-muted-foreground">
                {deviceUpdateInfo?.update_available && (
                  <p>
                    Updating from <span className="font-medium text-foreground">{deviceUpdateInfo.installed_version}</span> to{" "}
                    <span className="font-medium text-foreground">{deviceUpdateInfo.latest_version}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-secondary">
              <p className="text-sm text-foreground">
                To confirm, type <code className="px-1.5 py-0.5 bg-background rounded font-mono font-bold">update</code> below:
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-input" className="text-sm text-muted-foreground">
                Confirmation
              </Label>
              <Input
                id="confirm-input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder='Type "update" to confirm'
                className="bg-secondary border-0 font-mono"
                autoComplete="off"
                autoFocus
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setInstallDialogOpen(false)}
              disabled={installing}
            >
              Cancel
            </Button>
            <Button
              onClick={handleInstall}
              disabled={!isConfirmValid || installing}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {installing ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Installing...
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 mr-2" />
                  Install Updates
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
