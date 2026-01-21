"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Mail, Server, Lock, User } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface EmailSettings {
  address?: string
  port?: string
  from?: string
  user?: string
  password?: string
  start_tls?: string
  tls?: string
  last_status?: string
}

interface EmailSectionProps {
  deviceId: number
  refreshKey?: number
}

export function EmailSection({ deviceId }: EmailSectionProps) {
  const [settings, setSettings] = useState<EmailSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/tool/e-mail/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setSettings(data as EmailSettings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch email settings")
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

  const isConfigured = settings?.address && settings.address !== ""
  const hasTls = settings?.tls === "yes" || settings?.start_tls === "yes"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          E-mail Settings
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {!isConfigured ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Mail className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No email server configured</p>
          <p className="text-sm mt-2">Configure SMTP settings to enable email notifications</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg p-6">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 rounded-lg bg-secondary">
              <Mail className="h-5 w-5 text-foreground" />
            </div>
            <div>
              <div className="font-medium text-foreground">SMTP Configuration</div>
              <div className="text-sm text-muted-foreground">
                {settings?.from || "No sender configured"}
              </div>
            </div>
            {settings?.last_status && (
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                settings.last_status === "succeeded"
                  ? "bg-secondary text-foreground"
                  : "bg-secondary text-muted-foreground"
              }`}>
                {settings.last_status}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <Server className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">Server</div>
                <div className="text-foreground font-medium">
                  {settings?.address || "-"}:{settings?.port || "25"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <Lock className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">Security</div>
                <div className="text-foreground font-medium">
                  {settings?.tls === "yes" ? "TLS" : settings?.start_tls === "yes" ? "STARTTLS" : "None"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <User className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">Username</div>
                <div className="text-foreground font-medium">
                  {settings?.user || "Not configured"}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <div>
                <div className="text-sm text-muted-foreground">From Address</div>
                <div className="text-foreground font-medium">
                  {settings?.from || "Not set"}
                </div>
              </div>
            </div>
          </div>

          {hasTls && (
            <div className="mt-4 p-3 bg-card border border-border rounded-lg flex items-center gap-2">
              <Lock className="h-4 w-4 text-foreground" />
              <span className="text-sm text-muted-foreground">Connection secured with {settings?.tls === "yes" ? "TLS" : "STARTTLS"}</span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
