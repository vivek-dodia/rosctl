"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Server, Info } from "lucide-react"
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
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={fetchIdentity}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Identity</h2>
        <Button variant="outline" size="sm" onClick={() => fetchIdentity(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 rounded-lg bg-foreground/10">
              <Server className="h-5 w-5 text-foreground" />
            </div>
            <h3 className="text-sm font-medium text-foreground">Device Identity</h3>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between">
              <span className="text-sm text-muted-foreground">Name:</span>
              <span className="text-sm text-foreground font-medium">{identity?.name || "MikroTik"}</span>
            </div>
          </div>
        </div>

        {routerboard && (
          <div className="bg-card rounded-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-[#8B5CF6]/10">
                <Info className="h-5 w-5 text-[#8B5CF6]" />
              </div>
              <h3 className="text-sm font-medium text-foreground">RouterBOARD</h3>
            </div>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Model:</span>
                <span className="text-sm text-foreground">{routerboard.model || "-"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Serial Number:</span>
                <code className="text-sm text-muted-foreground">{routerboard.serial_number || "-"}</code>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Firmware Type:</span>
                <span className="text-sm text-foreground">{routerboard.firmware_type || "-"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Current Firmware:</span>
                <span className="text-sm text-foreground">{routerboard.current_firmware || "-"}</span>
              </div>
              {routerboard.upgrade_firmware && routerboard.upgrade_firmware !== routerboard.current_firmware && (
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Upgrade Available:</span>
                  <span className="text-sm text-[#F59E0B]">{routerboard.upgrade_firmware}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {license && (
          <div className="bg-card rounded-lg p-6 md:col-span-2">
            <div className="flex items-center gap-3 mb-4">
              <div className="p-2 rounded-lg bg-[#4ADE80]/10">
                <Info className="h-5 w-5 text-[#4ADE80]" />
              </div>
              <h3 className="text-sm font-medium text-foreground">License</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Software ID</p>
                <code className="text-sm text-foreground">{license.software_id || "-"}</code>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">License Level</p>
                <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-[#4ADE80]/10 text-[#4ADE80]">
                  Level {license.level || license.nlevel || "-"}
                </span>
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Features</p>
                <span className="text-sm text-foreground">{license.features || "-"}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
