"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, ShieldCheck, ShieldX, Key, Calendar, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

// Parse days_valid or estimate from expires_after
const getDaysUntilExpiry = (cert: CertificateData): number => {
  // If days_valid is provided, use it
  if (cert.days_valid) {
    const days = parseInt(cert.days_valid, 10)
    if (!isNaN(days)) return days
  }

  // Try to parse invalid_after date (format: "jan/15/2025 12:00:00")
  if (cert.invalid_after) {
    try {
      // RouterOS date format: "jan/15/2025 12:00:00" or "2025-01-15"
      const dateStr = cert.invalid_after
      let expiryDate: Date | null = null

      // Try ISO format first
      if (dateStr.includes("-")) {
        expiryDate = new Date(dateStr)
      } else {
        // Parse RouterOS format (mon/dd/yyyy hh:mm:ss)
        const months: { [key: string]: number } = {
          jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
          jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
        }
        const parts = dateStr.split(" ")[0].split("/")
        if (parts.length === 3) {
          const month = months[parts[0].toLowerCase()]
          const day = parseInt(parts[1], 10)
          const year = parseInt(parts[2], 10)
          if (month !== undefined && !isNaN(day) && !isNaN(year)) {
            expiryDate = new Date(year, month, day)
          }
        }
      }

      if (expiryDate && !isNaN(expiryDate.getTime())) {
        const now = new Date()
        const diffTime = expiryDate.getTime() - now.getTime()
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        return diffDays
      }
    } catch {
      // Fall through to default
    }
  }

  return Infinity
}

interface CertificateData {
  _index?: string
  name?: string
  common_name?: string
  fingerprint?: string
  invalid_before?: string
  invalid_after?: string
  expires_after?: string
  days_valid?: string
  trusted?: string
  key_type?: string
  key_size?: string
  subject_alt_name?: string
  ca?: string
  private_key?: string
  issued?: string
  revoked?: string
  expired?: string
}

interface CertificatesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function CertificatesSection({ deviceId }: CertificatesSectionProps) {
  const [certs, setCerts] = useState<CertificateData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchCerts = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/certificate/print")
      if (result.success && result.data) {
        setCerts(result.data as CertificateData[])
      } else {
        setError(result.error || "Failed to fetch certificates")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch certificates")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
    onRefresh: () => fetchCerts(false),
  })

  useEffect(() => {
    fetchCerts(true)
  }, [fetchCerts])

  const isExpired = (cert: CertificateData) => cert.expired === "true"
  const isTrusted = (cert: CertificateData) => cert.trusted === "true"
  const isCA = (cert: CertificateData) => cert.ca === "true" || cert.ca === "yes"
  const hasPrivateKey = (cert: CertificateData) => cert.private_key === "true" || cert.private_key === "yes"
  const isExpiringSoon = (cert: CertificateData, days: number = 30) => {
    if (isExpired(cert)) return false
    const daysUntilExpiry = getDaysUntilExpiry(cert)
    return daysUntilExpiry <= days && daysUntilExpiry > 0
  }

  // Calculate warnings
  const expiredCerts = certs.filter(c => isExpired(c))
  const expiringCerts = certs.filter(c => isExpiringSoon(c, 30))
  const criticalCerts = certs.filter(c => isExpiringSoon(c, 7))
  const hasWarnings = expiredCerts.length > 0 || expiringCerts.length > 0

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
        <Button variant="outline" size="sm" onClick={() => fetchCerts(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Certificates ({certs.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchCerts(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Certificate Expiry Warnings */}
      {hasWarnings && (
        <div className="bg-card rounded-lg p-4 border border-border">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-foreground mb-1">
                Certificate Attention Required
              </h4>
              <p className="text-sm text-muted-foreground mb-2">
                Some certificates need attention. Review and renew as needed.
              </p>
              <div className="flex flex-wrap gap-2">
                {expiredCerts.length > 0 && (
                  <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-medium">
                    {expiredCerts.length} expired certificate{expiredCerts.length !== 1 ? "s" : ""}
                  </span>
                )}
                {criticalCerts.length > 0 && (
                  <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-medium">
                    {criticalCerts.length} expiring within 7 days
                  </span>
                )}
                {expiringCerts.filter(c => !criticalCerts.includes(c)).length > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium">
                    {expiringCerts.filter(c => !criticalCerts.includes(c)).length} expiring within 30 days
                  </span>
                )}
              </div>
              {(expiredCerts.length > 0 || expiringCerts.length > 0) && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Affected: {[...expiredCerts, ...expiringCerts].slice(0, 3).map(c => c.name || c.common_name).join(", ")}
                  {[...expiredCerts, ...expiringCerts].length > 3 && ` +${[...expiredCerts, ...expiringCerts].length - 3} more`}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {certs.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No certificates found</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Common Name</th>
                  <th className="p-4 text-left font-medium">Key</th>
                  <th className="p-4 text-left font-medium">Expires</th>
                  <th className="p-4 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {certs.map((cert, idx) => (
                  <tr
                    key={`${cert.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isExpired(cert) ? "opacity-50" : ""
                    } ${
                      isExpiringSoon(cert, 7) ? "bg-red-500/5" : isExpiringSoon(cert, 30) ? "bg-secondary/50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{cert._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {isExpired(cert) ? (
                          <ShieldX className="h-4 w-4 text-red-500" />
                        ) : isTrusted(cert) ? (
                          <ShieldCheck className="h-4 w-4 text-green-500" />
                        ) : (
                          <Shield className="h-4 w-4 text-foreground" />
                        )}
                        <span className="text-sm font-medium text-foreground">{cert.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{cert.common_name || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2">
                        {hasPrivateKey(cert) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            <Key className="h-3 w-3" />
                            Private
                          </span>
                        )}
                        {cert.key_type && (
                          <span className="text-xs text-muted-foreground">
                            {cert.key_type} {cert.key_size}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        {cert.invalid_after || cert.expires_after || "-"}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-1 flex-wrap">
                        {isExpired(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-400">
                            Expired
                          </span>
                        )}
                        {isExpiringSoon(cert, 7) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-400">
                            Expiring Soon
                          </span>
                        )}
                        {!isExpiringSoon(cert, 7) && isExpiringSoon(cert, 30) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            Expiring
                          </span>
                        )}
                        {isTrusted(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            Trusted
                          </span>
                        )}
                        {isCA(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            CA
                          </span>
                        )}
                        {!isExpired(cert) && !isExpiringSoon(cert, 30) && !isTrusted(cert) && !isCA(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            Valid
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
