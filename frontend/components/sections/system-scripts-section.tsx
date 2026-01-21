"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, FileCode, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface ScriptData {
  _index?: string
  name?: string
  owner?: string
  policy?: string
  dont_require_permissions?: string
  last_started?: string
  run_count?: string
  source?: string
  comment?: string
}

interface SystemScriptsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemScriptsSection({ deviceId }: SystemScriptsSectionProps) {
  const [scripts, setScripts] = useState<ScriptData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedScript, setExpandedScript] = useState<string | null>(null)

  const fetchScripts = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/script/print")
      if (result.success && result.data) {
        setScripts(result.data as ScriptData[])
      } else {
        setError(result.error || "Failed to fetch scripts")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch scripts")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchScripts(false),
  })

  useEffect(() => {
    fetchScripts(true)
  }, [fetchScripts])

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
        <Button variant="outline" size="sm" onClick={() => fetchScripts()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Scripts ({scripts.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchScripts(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {scripts.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          No scripts configured
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {scripts.map((script, idx) => (
            <div key={`${script.name}-${idx}`} className="bg-card rounded-lg overflow-hidden">
              <div
                className="p-4 flex items-center justify-between cursor-pointer hover:bg-secondary transition-colors"
                onClick={() => setExpandedScript(expandedScript === script.name ? null : script.name || null)}
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-foreground/10">
                    <FileCode className="h-5 w-5 text-foreground" />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-foreground">{script.name || "Unnamed Script"}</h3>
                    <p className="text-xs text-muted-foreground">
                      Owner: {script.owner || "-"} | Run count: {script.run_count || "0"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  {script.last_started && (
                    <span className="text-xs text-muted-foreground">Last run: {script.last_started}</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {expandedScript === script.name ? "▼" : "▶"}
                  </span>
                </div>
              </div>

              {expandedScript === script.name && script.source && (
                <div className="border-t border-border">
                  <pre className="p-4 text-xs text-muted-foreground bg-secondary/50 overflow-x-auto max-h-64 overflow-y-auto">
                    <code>{script.source}</code>
                  </pre>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
