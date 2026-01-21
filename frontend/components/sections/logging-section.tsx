"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, FileText, Settings, Target } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface LoggingAction {
  _index?: string
  name?: string
  target?: string
  remote?: string
  remote_port?: string
  src_address?: string
  bsd_syslog?: string
  syslog_time_format?: string
  syslog_facility?: string
  syslog_severity?: string
  disk_file_name?: string
  disk_file_count?: string
  disk_lines_per_file?: string
  disk_stop_on_full?: string
  memory_lines?: string
  memory_stop_on_full?: string
  default?: string
}

interface LoggingRule {
  _index?: string
  topics?: string
  action?: string
  prefix?: string
  disabled?: string
}

interface LoggingSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "rules" | "actions"

export function LoggingSection({ deviceId }: LoggingSectionProps) {
  const [rules, setRules] = useState<LoggingRule[]>([])
  const [actions, setActions] = useState<LoggingAction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("rules")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "rules") {
        const result = await api.executeCommand(deviceId, "/system/logging/print")
        if (result.success && result.data) {
          setRules(result.data as LoggingRule[])
        } else {
          setRules([])
        }
      } else {
        const result = await api.executeCommand(deviceId, "/system/logging/action/print")
        if (result.success && result.data) {
          setActions(result.data as LoggingAction[])
        } else {
          setActions([])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch logging config")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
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

  const getTargetColor = (target: string) => {
    switch (target?.toLowerCase()) {
      case "memory": return "bg-secondary text-foreground"
      case "disk": return "bg-secondary text-foreground"
      case "remote": return "bg-secondary text-foreground"
      case "echo": return "bg-secondary text-muted-foreground"
      default: return "bg-secondary text-foreground"
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Logging ({activeTab === "rules" ? rules.length : actions.length})
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("rules")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "rules" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <FileText className="h-4 w-4" />
          Rules
        </button>
        <button
          onClick={() => setActiveTab("actions")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "actions" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Target className="h-4 w-4" />
          Actions
        </button>
      </div>

      {activeTab === "rules" ? (
        rules.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No logging rules configured</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Topics</th>
                    <th className="p-4 text-left font-medium">Action</th>
                    <th className="p-4 text-left font-medium">Prefix</th>
                    <th className="p-4 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rules.map((rule, idx) => (
                    <tr
                      key={`${rule.topics}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        rule.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{rule._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground">{rule.topics || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs bg-secondary text-foreground">
                          {rule.action || "memory"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{rule.prefix || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          rule.disabled === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {rule.disabled === "true" ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        actions.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Target className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No logging actions configured</p>
          </div>
        ) : (
          <div className="space-y-3">
            {actions.map((action, idx) => (
              <div key={`${action.name}-${idx}`} className="bg-card rounded-lg p-4">
                <div className="flex items-center gap-3 mb-3">
                  <Settings className="h-5 w-5 text-foreground" />
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-foreground">{action.name || "unnamed"}</span>
                    {action.default === "true" && (
                      <span className="px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">Default</span>
                    )}
                  </div>
                  <span className={`ml-auto px-2 py-0.5 rounded text-xs font-medium ${getTargetColor(action.target || "")}`}>
                    {action.target || "memory"}
                  </span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  {action.target === "remote" && action.remote && (
                    <>
                      <div className="p-2 bg-secondary rounded">
                        <div className="text-muted-foreground text-xs">Remote</div>
                        <div className="text-foreground font-mono">{action.remote}</div>
                      </div>
                      <div className="p-2 bg-secondary rounded">
                        <div className="text-muted-foreground text-xs">Port</div>
                        <div className="text-foreground">{action.remote_port || "514"}</div>
                      </div>
                    </>
                  )}
                  {action.target === "disk" && (
                    <>
                      <div className="p-2 bg-secondary rounded">
                        <div className="text-muted-foreground text-xs">File Name</div>
                        <div className="text-foreground">{action.disk_file_name || "log"}</div>
                      </div>
                      <div className="p-2 bg-secondary rounded">
                        <div className="text-muted-foreground text-xs">Lines/File</div>
                        <div className="text-foreground">{action.disk_lines_per_file || "1000"}</div>
                      </div>
                    </>
                  )}
                  {action.target === "memory" && (
                    <div className="p-2 bg-secondary rounded">
                      <div className="text-muted-foreground text-xs">Memory Lines</div>
                      <div className="text-foreground">{action.memory_lines || "1000"}</div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  )
}
