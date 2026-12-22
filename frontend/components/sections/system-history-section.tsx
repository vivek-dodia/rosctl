"use client"

import { Fragment, useCallback, useEffect, useMemo, useState } from "react"
import { format, formatDistanceToNow } from "date-fns"
import { ChevronRight, History, Loader2, RefreshCw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { changeMatches, historyChanges, tidyCommand, type HistoryRow } from "@/lib/system-history"
import { cn } from "@/lib/utils"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { SectionError } from "@/components/section-error"

interface SystemHistorySectionProps {
  deviceId: number
  refreshKey?: number
}

function Command({ label, command }: { label: string; command: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground mb-1">{label}</dt>
      <dd><code className="block text-xs font-mono whitespace-pre-wrap break-all bg-muted/60 rounded-md px-3 py-2">{tidyCommand(command)}</code></dd>
    </div>
  )
}

/**
 * The router's own record of configuration changes (`/system/history`): what changed, who did
 * it, from where, and the command that was run with the one that would take it back. RouterOS
 * keeps the list in memory, so it starts again at each reboot.
 */
export function SystemHistorySection({ deviceId }: SystemHistorySectionProps) {
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/history/print")
      if (result.success && result.data) {
        setRows(result.data as HistoryRow[])
      } else {
        setError(result.error || "Failed to fetch history")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch history")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

  const changes = useMemo(() => historyChanges(rows), [rows])
  const shown = useMemo(() => changes.filter((change) => changeMatches(change, search)), [changes, search])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <SectionError error={error} onRetry={() => fetchData(true)} />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Configuration History ({search ? `${shown.length} of ${changes.length}` : changes.length})
          </h2>
          <p className="text-sm text-muted-foreground">Changes since the router last started; the router does not keep them across a reboot.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Change, user, address, command..."
              aria-label="Search the history"
              className="h-9 w-72 pl-9 pr-8 rounded-lg bg-secondary text-sm outline-none focus:ring-1 focus:ring-ring"
            />
            {search && (
              <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </Button>
        </div>
      </div>

      {changes.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <History className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No configuration changes since the router last started</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-sm text-muted-foreground">No change matches the search.</div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 pr-0 w-8" />
                  <th className="p-4 text-left font-medium">When</th>
                  <th className="p-4 text-left font-medium">Change</th>
                  <th className="p-4 text-left font-medium">By</th>
                  <th className="p-4 text-left font-medium">From</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((change) => {
                  const detail = Boolean(change.redo || change.undo)
                  const isOpen = detail && open === change.key
                  return (
                    <Fragment key={change.key}>
                      <tr
                        className={cn("border-b border-border last:border-0 transition-colors", detail && "cursor-pointer hover:bg-secondary")}
                        onClick={detail ? () => setOpen(isOpen ? null : change.key) : undefined}
                      >
                        <td className="p-4 pr-0">
                          {detail && (
                            <button aria-expanded={isOpen} aria-label={isOpen ? "Hide the commands" : "Show the commands"} className="text-muted-foreground hover:text-foreground">
                              <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
                            </button>
                          )}
                        </td>
                        <td className="p-4 text-sm whitespace-nowrap" title={change.at ? `${format(change.at, "PPpp")} on the router's clock` : undefined}>
                          {change.at ? formatDistanceToNow(change.at, { addSuffix: true }) : change.time || <span className="text-muted-foreground">—</span>}
                          {change.at && <span className="block text-xs text-muted-foreground tabular-nums">{change.time}</span>}
                        </td>
                        <td className="p-4 text-sm">
                          {change.action}
                          {change.redo && <span className="block text-xs text-muted-foreground font-mono truncate max-w-[520px]">{tidyCommand(change.redo)}</span>}
                        </td>
                        <td className="p-4 text-sm whitespace-nowrap">
                          {change.by ?? <span className="text-muted-foreground">system</span>}
                          {change.policy && <span className="block text-xs text-muted-foreground">{change.policy}</span>}
                        </td>
                        <td className="p-4 text-sm whitespace-nowrap">
                          {change.from ? <span className="tabular-nums">{change.from}</span> : <span className="text-muted-foreground">—</span>}
                          {change.via && <span className="block text-xs text-muted-foreground">{change.via}</span>}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border last:border-0 bg-muted/30">
                          <td />
                          <td colSpan={4} className="p-4 pt-3">
                            <dl className="grid gap-3 max-w-5xl">
                              {change.redo && <Command label="What was run" command={change.redo} />}
                              {change.undo && <Command label={change.undoable ? "What would take it back" : "The reverse (the router no longer offers to undo this)"} command={change.undo} />}
                            </dl>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
