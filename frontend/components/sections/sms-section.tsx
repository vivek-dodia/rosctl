"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, MessageSquare, Inbox, Send, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SmsSettings {
  port?: string
  channel?: string
  auto_read?: string
  receive_enabled?: string
  secret?: string
  allowed_number?: string
}

interface SmsMessage {
  _index?: string
  phone?: string
  message?: string
  type?: string
  timestamp?: string
  status?: string
}

interface SmsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "inbox"

export function SmsSection({ deviceId }: SmsSectionProps) {
  const [settings, setSettings] = useState<SmsSettings | null>(null)
  const [messages, setMessages] = useState<SmsMessage[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "settings") {
        const result = await api.executeCommand(deviceId, "/tool/sms/print")
        if (result.success && result.data) {
          const data = Array.isArray(result.data) ? result.data[0] : result.data
          setSettings(data as SmsSettings)
        }
      } else {
        const result = await api.executeCommand(deviceId, "/tool/sms/inbox/print")
        if (result.success && result.data) {
          setMessages(result.data as SmsMessage[])
        } else {
          setMessages([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch SMS data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const isEnabled = settings?.receive_enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          SMS
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("settings")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "settings" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Settings
        </button>
        <button
          onClick={() => setActiveTab("inbox")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "inbox" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Inbox className="h-4 w-4" />
          Inbox ({messages.length})
        </button>
      </div>

      {activeTab === "settings" ? (
        !settings ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>SMS not available on this device</p>
            <p className="text-sm mt-2">This device may not have GSM/LTE modem</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
                <MessageSquare className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div>
                <div className="font-medium text-foreground">SMS Gateway</div>
                <div className="text-sm text-muted-foreground">
                  Port: {settings.port || "Not configured"}
                </div>
              </div>
              <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${
                isEnabled ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
              }`}>
                {isEnabled ? "Receiving" : "Disabled"}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-muted-foreground">Channel</div>
                <div className="text-foreground font-medium">{settings.channel || "-"}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Auto Read</div>
                <div className="text-foreground font-medium">{settings.auto_read === "true" ? "Yes" : "No"}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Allowed Number</div>
                <div className="text-foreground font-medium">{settings.allowed_number || "Any"}</div>
              </div>
              <div>
                <div className="text-muted-foreground">Secret Required</div>
                <div className="text-foreground font-medium">{settings.secret ? "Yes" : "No"}</div>
              </div>
            </div>
          </div>
        )
      ) : (
        messages.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Inbox className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No SMS messages</p>
            <p className="text-sm mt-2">Received messages will appear here</p>
          </div>
        ) : (
          <div className="space-y-2">
            {messages.map((msg, idx) => (
              <div key={`${msg.phone}-${idx}`} className="bg-card rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">{msg.phone || "Unknown"}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{msg.timestamp || "-"}</span>
                </div>
                <p className="text-sm text-muted-foreground bg-secondary rounded p-2">
                  {msg.message || "(empty)"}
                </p>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
