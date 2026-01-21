"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Eye, Activity, Mail, MessageSquare, Gauge, ArrowRight, Radio, Bug } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface NetwatchEntry {
  _index?: string
  host?: string
  status?: string
  since?: string
  disabled?: string
}

interface TrafficFlow {
  _index?: string
  enabled?: string
  interfaces?: string
  targets?: string
}

interface EmailConfig {
  _index?: string
  address?: string
  from?: string
  port?: string
  start_tls?: string
}

interface Graphing {
  _index?: string
  interface?: string
  allow_address?: string
  disabled?: string
}

interface ToolsOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "netwatch" | "traffic" | "email" | "graphing"

export function ToolsOverviewSection({ deviceId, onNavigate }: ToolsOverviewSectionProps) {
  const [netwatch, setNetwatch] = useState<NetwatchEntry[]>([])
  const [trafficFlow, setTrafficFlow] = useState<TrafficFlow[]>([])
  const [emailConfig, setEmailConfig] = useState<EmailConfig | null>(null)
  const [graphing, setGraphing] = useState<Graphing[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [netwatchResult, trafficResult, emailResult, graphingResult] = await Promise.all([
        api.executeCommand(deviceId, "/tool/netwatch/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/traffic-flow/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/tool/e-mail/print").catch(() => ({ success: false, data: null })),
        api.executeCommand(deviceId, "/tool/graphing/interface/print").catch(() => ({ success: false, data: [] })),
      ])

      setNetwatch(netwatchResult.success && netwatchResult.data ? netwatchResult.data as NetwatchEntry[] : [])
      setTrafficFlow(trafficResult.success && trafficResult.data ? trafficResult.data as TrafficFlow[] : [])
      if (emailResult.success && emailResult.data) {
        const emailData = Array.isArray(emailResult.data) ? emailResult.data[0] : emailResult.data
        setEmailConfig(emailData as EmailConfig)
      }
      setGraphing(graphingResult.success && graphingResult.data ? graphingResult.data as Graphing[] : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch tools data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAllData(false),
  })

  useEffect(() => {
    fetchAllData(true)
  }, [fetchAllData])

  // Calculate stats
  const netwatchUp = netwatch.filter(n => n.status === "up" && n.disabled !== "true").length
  const netwatchDown = netwatch.filter(n => n.status === "down" && n.disabled !== "true").length
  const netwatchTotal = netwatch.filter(n => n.disabled !== "true").length
  const trafficFlowEnabled = trafficFlow.some(t => t.enabled === "true")
  const emailConfigured = !!(emailConfig?.address)
  const graphingEnabled = graphing.filter(g => g.disabled !== "true").length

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
        <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Activity },
    { id: "netwatch", label: "Netwatch", icon: Eye },
    { id: "traffic", label: "Traffic Flow", icon: Gauge },
    { id: "email", label: "E-mail", icon: Mail },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Tools Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setActiveTab("netwatch")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "netwatch" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${netwatchDown > 0 ? "bg-destructive" : netwatchUp > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Netwatch</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{netwatchUp}/{netwatchTotal}</div>
          <div className="text-xs text-muted-foreground mt-1">{netwatchDown > 0 ? `${netwatchDown} down` : "hosts up"}</div>
        </button>

        <button
          onClick={() => setActiveTab("traffic")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "traffic" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${trafficFlowEnabled ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Traffic Flow</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{trafficFlowEnabled ? "On" : "Off"}</div>
          <div className="text-xs text-muted-foreground mt-1">NetFlow export</div>
        </button>

        <button
          onClick={() => setActiveTab("email")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "email" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${emailConfigured ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">E-mail</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{emailConfigured ? "Set" : "Not Set"}</div>
          <div className="text-xs text-muted-foreground mt-1">{emailConfig?.address || "No SMTP server"}</div>
        </button>

        <button
          onClick={() => onNavigate?.("graphing")}
          className="bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50"
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${graphingEnabled > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Graphing</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{graphingEnabled}</div>
          <div className="text-xs text-muted-foreground mt-1">interfaces monitored</div>
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* Netwatch Section */}
      {(activeTab === "all" || activeTab === "netwatch") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Netwatch Hosts</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("netwatch")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {netwatch.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Eye className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No netwatch entries configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Host</th>
                    <th className="p-3 text-left font-medium">Status</th>
                    <th className="p-3 text-left font-medium">Since</th>
                  </tr>
                </thead>
                <tbody>
                  {netwatch.slice(0, activeTab === "all" ? 5 : undefined).map((entry, idx) => (
                    <tr
                      key={`netwatch-${entry.host}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        entry.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{entry.host || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          entry.status === "up"
                            ? "bg-secondary text-foreground"
                            : entry.status === "down"
                            ? "bg-destructive/10 text-destructive"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {entry.status || "unknown"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{entry.since || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && netwatch.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("netwatch")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{netwatch.length - 5} more entries
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Traffic Flow Section */}
      {(activeTab === "all" || activeTab === "traffic") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Traffic Flow</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("traffic-flow")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                Configure <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {trafficFlow.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Gauge className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">Traffic Flow not configured</p>
            </div>
          ) : (
            <div className="p-4">
              {trafficFlow.map((flow, idx) => (
                <div key={`flow-${idx}`} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-foreground">
                      Status: <span className={flow.enabled === "true" ? "text-foreground" : "text-muted-foreground"}>
                        {flow.enabled === "true" ? "Enabled" : "Disabled"}
                      </span>
                    </p>
                    {flow.interfaces && (
                      <p className="text-xs text-muted-foreground mt-1">Interfaces: {flow.interfaces}</p>
                    )}
                    {flow.targets && (
                      <p className="text-xs text-muted-foreground">Targets: {flow.targets}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Email Configuration Section */}
      {(activeTab === "all" || activeTab === "email") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">E-mail Configuration</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("email")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                Configure <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {!emailConfigured ? (
            <div className="p-6 text-center text-muted-foreground">
              <Mail className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">E-mail not configured</p>
            </div>
          ) : (
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">SMTP Server</span>
                <code className="text-sm text-foreground">{emailConfig?.address || "-"}</code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Port</span>
                <code className="text-sm text-foreground">{emailConfig?.port || "25"}</code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">From</span>
                <code className="text-sm text-foreground">{emailConfig?.from || "-"}</code>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Start TLS</span>
                <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                  emailConfig?.start_tls === "yes" ? "bg-secondary text-foreground" : "bg-secondary text-muted-foreground"
                }`}>
                  {emailConfig?.start_tls === "yes" ? "Yes" : "No"}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
