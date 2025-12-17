"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, ShieldCheck, ShieldX, Key, Calendar } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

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
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-green-500/20 text-green-400">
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
                        {isTrusted(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-green-500/20 text-green-400">
                            Trusted
                          </span>
                        )}
                        {isCA(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            CA
                          </span>
                        )}
                        {!isExpired(cert) && !isTrusted(cert) && !isCA(cert) && (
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
