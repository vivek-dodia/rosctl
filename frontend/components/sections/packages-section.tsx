"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Package, Check, X, Download, ArrowUpCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api, FirmwareCheckResponse } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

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
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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

  const isDisabled = (pkg: PackageData) => pkg.disabled === "true"
  const isScheduled = (pkg: PackageData) => pkg.scheduled === "true" || !!pkg.scheduled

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
    </div>
  )
}
