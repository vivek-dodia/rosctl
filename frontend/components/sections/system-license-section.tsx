"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Key, Shield, Calendar, Award } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface License {
  software_id?: string
  nlevel?: string
  level?: string
  features?: string
  upgradable_to?: string
  next_renewal_at?: string
  deadline_at?: string
}

interface SystemLicenseSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemLicenseSection({ deviceId }: SystemLicenseSectionProps) {
  const [license, setLicense] = useState<License | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/license/print")
      if (result.success && result.data) {
        const licenseData = Array.isArray(result.data) ? result.data[0] : result.data
        setLicense(licenseData as License)
      } else {
        setError(result.error || "Failed to fetch license info")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch license info")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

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
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const getLevelColor = (level: string | undefined) => {
    const lvl = parseInt(level || "0")
    if (lvl >= 6) return "bg-secondary text-foreground" // P1 (unlimited)
    if (lvl >= 5) return "bg-secondary text-foreground" // L5
    if (lvl >= 4) return "bg-secondary text-foreground" // L4
    if (lvl >= 3) return "bg-secondary text-muted-foreground" // L3
    return "bg-secondary text-muted-foreground" // Free or demo
  }

  const getLevelName = (level: string | undefined) => {
    const lvl = parseInt(level || "0")
    if (lvl >= 6) return "P1 (Unlimited)"
    if (lvl === 5) return "Level 5"
    if (lvl === 4) return "Level 4"
    if (lvl === 3) return "Level 3"
    if (lvl === 1) return "Free"
    return `Level ${lvl}`
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">License</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg p-6">
        <div className="flex items-center gap-4 mb-6">
          <div className="p-3 rounded-lg bg-secondary">
            <Award className="h-6 w-6 text-foreground" />
          </div>
          <div>
            <div className="text-xl font-medium text-foreground">
              {getLevelName(license?.level || license?.nlevel)}
            </div>
            <div className="text-sm text-muted-foreground">
              RouterOS License
            </div>
          </div>
          <span className={`ml-auto px-3 py-1 rounded text-sm font-medium ${getLevelColor(license?.level || license?.nlevel)}`}>
            Level {license?.level || license?.nlevel || "0"}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
            <Key className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Software ID</div>
              <div className="text-foreground font-medium font-mono text-sm">
                {license?.software_id || "-"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
            <Shield className="h-5 w-5 text-muted-foreground" />
            <div>
              <div className="text-sm text-muted-foreground">Features</div>
              <div className="text-foreground font-medium">{license?.features || "Standard"}</div>
            </div>
          </div>

          {license?.upgradable_to && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
              <Award className="h-5 w-5 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">Upgradable To</div>
                <div className="text-foreground font-medium">{license.upgradable_to}</div>
              </div>
            </div>
          )}

          {license?.next_renewal_at && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-secondary/50">
              <Calendar className="h-5 w-5 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">Next Renewal</div>
                <div className="text-foreground font-medium">{license.next_renewal_at}</div>
              </div>
            </div>
          )}

          {license?.deadline_at && (
            <div className="flex items-center gap-3 p-3 rounded-lg bg-yellow-500/10 border border-yellow-500/30">
              <Calendar className="h-5 w-5 text-yellow-400" />
              <div>
                <div className="text-sm text-muted-foreground">Deadline</div>
                <div className="text-yellow-400 font-medium">{license.deadline_at}</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
