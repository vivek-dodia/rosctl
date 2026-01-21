"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe, Lock, Unlock, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ServiceData {
  _index?: string
  name?: string
  port?: string
  address?: string
  disabled?: string
  invalid?: string
  certificate?: string
  tls_version?: string
}

interface ServicesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function ServicesSection({ deviceId }: ServicesSectionProps) {
  const [services, setServices] = useState<ServiceData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchServices = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/service/print")
      if (result.success && result.data) {
        setServices(result.data as ServiceData[])
      } else {
        setError(result.error || "Failed to fetch services")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch services")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchServices(false),
  })

  useEffect(() => {
    fetchServices(true)
  }, [fetchServices])

  const isDisabled = (svc: ServiceData) => svc.disabled === "true"
  const hasSSL = (svc: ServiceData) => !!svc.certificate || svc.name?.includes("ssl") || svc.name?.includes("api-ssl")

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
        <Button variant="outline" size="sm" onClick={() => fetchServices(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">IP Services ({services.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchServices(false)} disabled={isRefreshing}>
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
                <th className="p-4 text-left font-medium">Service</th>
                <th className="p-4 text-left font-medium">Port</th>
                <th className="p-4 text-left font-medium">Address</th>
                <th className="p-4 text-left font-medium">Certificate</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {services.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    No services found
                  </td>
                </tr>
              ) : (
                services.map((svc, idx) => (
                  <tr
                    key={`${svc.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(svc) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{svc._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {hasSSL(svc) ? (
                          <Lock className="h-4 w-4 text-foreground" />
                        ) : (
                          <Globe className="h-4 w-4 text-foreground" />
                        )}
                        <span className="text-sm font-medium text-foreground">{svc.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground bg-secondary px-2 py-0.5 rounded">
                        {svc.port || "-"}
                      </code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">
                        {svc.address || "0.0.0.0/0"}
                      </span>
                    </td>
                    <td className="p-4">
                      {svc.certificate ? (
                        <span className="inline-flex items-center gap-1 text-sm text-foreground">
                          <Shield className="h-3 w-3" />
                          {svc.certificate}
                        </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      {isDisabled(svc) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                          <Unlock className="h-3 w-3" />
                          Disabled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          <Lock className="h-3 w-3" />
                          Enabled
                        </span>
                      )}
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
