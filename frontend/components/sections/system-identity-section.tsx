"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Server, Info, ChevronsUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface IdentityData {
  name?: string
}

interface RouterboardData {
  routerboard?: string
  model?: string
  serial_number?: string
  firmware_type?: string
  factory_firmware?: string
  current_firmware?: string
  upgrade_firmware?: string
}

interface LicenseData {
  software_id?: string
  level?: string
  features?: string
  nlevel?: string
}

interface SystemIdentitySectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemIdentitySection({ deviceId }: SystemIdentitySectionProps) {
  const [identity, setIdentity] = useState<IdentityData | null>(null)
  const [routerboard, setRouterboard] = useState<RouterboardData | null>(null)
  const [license, setLicense] = useState<LicenseData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchIdentity = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [identityResult, routerboardResult, licenseResult] = await Promise.all([
        api.executeCommand(deviceId, "/system/identity/print"),
        api.executeCommand(deviceId, "/system/routerboard/print"),
        api.executeCommand(deviceId, "/system/license/print"),
      ])

      if (identityResult.success && identityResult.data && Array.isArray(identityResult.data)) {
        setIdentity(identityResult.data[0] as IdentityData)
      }
      if (routerboardResult.success && routerboardResult.data && Array.isArray(routerboardResult.data)) {
        setRouterboard(routerboardResult.data[0] as RouterboardData)
      }
      if (licenseResult.success && licenseResult.data && Array.isArray(licenseResult.data)) {
        setLicense(licenseResult.data[0] as LicenseData)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch system identity")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchIdentity(false),
  })

  useEffect(() => {
    fetchIdentity(true)
  }, [fetchIdentity])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchIdentity(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  // Collect all data into a flat structure for table display
  const infoRows = [
    { label: "Identity Name", value: identity?.name || "MikroTik", category: "Device" },
    ...(routerboard ? [
      { label: "Model", value: routerboard.model || "-", category: "RouterBOARD" },
      { label: "Serial Number", value: routerboard.serial_number || "-", category: "RouterBOARD", code: true },
      { label: "Firmware Type", value: routerboard.firmware_type || "-", category: "RouterBOARD" },
      { label: "Current Firmware", value: routerboard.current_firmware || "-", category: "RouterBOARD" },
      ...(routerboard.upgrade_firmware && routerboard.upgrade_firmware !== routerboard.current_firmware
        ? [{ label: "Upgrade Available", value: routerboard.upgrade_firmware, category: "RouterBOARD" }]
        : []),
    ] : []),
    ...(license ? [
      { label: "Software ID", value: license.software_id || "-", category: "License", code: true },
      { label: "License Level", value: `Level ${license.level || license.nlevel || "-"}`, category: "License" },
      { label: "Features", value: license.features || "-", category: "License" },
    ] : []),
  ]

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Identity</h2>
        <Button variant="outline" size="sm" onClick={() => fetchIdentity(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Property
                  <ChevronsUpDown className="h-4 w-4" />
                </div>
              </th>
              <th className="p-4 text-left font-medium">Value</th>
              <th className="p-4 text-left font-medium">Category</th>
            </tr>
          </thead>
          <tbody>
            {infoRows.map((row, idx) => (
              <tr key={idx} className="border-b border-border hover:bg-secondary/50 transition-colors last:border-b-0">
                <td className="p-4">
                  <span className="text-sm text-muted-foreground">{row.label}</span>
                </td>
                <td className="p-4">
                  {row.code ? (
                    <code className="text-sm text-foreground">{row.value}</code>
                  ) : (
                    <span className="text-sm font-medium text-foreground">{row.value}</span>
                  )}
                </td>
                <td className="p-4">
                  <span className="text-xs text-muted-foreground px-2 py-0.5 bg-secondary rounded">
                    {row.category}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
