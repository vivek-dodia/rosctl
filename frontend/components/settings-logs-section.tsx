"use client"

import { useEffect, useState, useCallback, Fragment } from "react"
import { api, SystemLog, LogLevel, LogCategory } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import {
  Loader2,
  Trash2,
  AlertCircle,
  AlertTriangle,
  Info,
  Bug,
  Flame,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ScrollText,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

const levelConfig: Record<LogLevel, { icon: typeof Info; color: string; bg: string }> = {
  debug: { icon: Bug, color: "text-muted-foreground", bg: "bg-muted" },
  info: { icon: Info, color: "text-foreground", bg: "bg-secondary" },
  warning: { icon: AlertTriangle, color: "text-foreground", bg: "bg-secondary" },
  error: { icon: AlertCircle, color: "text-destructive", bg: "bg-destructive/10" },
  critical: { icon: Flame, color: "text-destructive", bg: "bg-destructive/10" },
}

const categoryLabels: Record<string, string> = {
  health_check: "Health Check",
  connection: "Connection",
  command: "Command",
  agent: "Agent",
  auth: "Auth",
  device: "Device",
  backup: "Backup",
  enrollment: "Enrollment",
  settings: "Settings",
  user: "User",
  staging: "Staging",
  netbox: "NetBox",
  kea: "Kea DHCP",
  romon: "RoMON",
}

const PAGE_SIZE = 50
const AUTO_REFRESH_INTERVAL = 10000 // 10 seconds

export function SettingsLogsSection() {
  const { user } = useAuth()
  const isSuperuser = user?.role === "superuser"

  const [logs, setLogs] = useState<SystemLog[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters
  const [search, setSearch] = useState("")
  const [levelFilter, setLevelFilter] = useState<LogLevel | "all">("all")
  const [categoryFilter, setCategoryFilter] = useState<LogCategory | "all">("all")
  const [page, setPage] = useState(0)

  // Expanded rows
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())

  // Clear logs dialog
  const [isClearDialogOpen, setIsClearDialogOpen] = useState(false)
  const [isClearing, setIsClearing] = useState(false)

  // Auto-refresh
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null)

  const fetchLogs = useCallback(async () => {
    try {
      setError(null)
      const result = await api.getSystemLogs({
        level: levelFilter === "all" ? undefined : levelFilter,
        category: categoryFilter === "all" ? undefined : categoryFilter,
        search: search || undefined,
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
      })
      setLogs(result.logs)
      setTotal(result.total)
      setLastRefresh(new Date())
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch logs")
    } finally {
      setLoading(false)
    }
  }, [levelFilter, categoryFilter, search, page])

  // Initial fetch and filter changes
  useEffect(() => {
    setLoading(true)
    fetchLogs()
  }, [fetchLogs])

  // Auto-refresh
  useEffect(() => {
    if (!autoRefresh) return

    const interval = setInterval(() => {
      fetchLogs()
    }, AUTO_REFRESH_INTERVAL)

    return () => clearInterval(interval)
  }, [autoRefresh, fetchLogs])

  // Reset page when filters change
  useEffect(() => {
    setPage(0)
  }, [levelFilter, categoryFilter, search])

  const handleClearLogs = async () => {
    setIsClearing(true)
    try {
      await api.clearSystemLogs()
      setIsClearDialogOpen(false)
      fetchLogs()
    } catch (err) {
      console.error("Failed to clear logs:", err)
    } finally {
      setIsClearing(false)
    }
  }

  const toggleRowExpand = (id: number) => {
    setExpandedRows((prev) => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      return next
    })
  }

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr)
    return date.toLocaleString()
  }

  const formatDetails = (details: Record<string, any> | null) => {
    if (!details) return null
    return JSON.stringify(details, null, 2)
  }

  const totalPages = Math.ceil(total / PAGE_SIZE)

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-medium">System Logs</h2>
        <p className="text-sm text-muted-foreground">
          View connection errors, health check failures, and system events
        </p>
      </div>

      {loading && logs.length === 0 ? (
        <div className="flex items-center justify-center h-20">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : error ? (
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
          <p className="text-destructive text-sm">{error}</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg border border-border p-4 space-y-4">
          {/* Header with count and actions */}
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              {total} log{total !== 1 ? "s" : ""} recorded
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setAutoRefresh(!autoRefresh)}
              >
                <RefreshCw className={`h-4 w-4 mr-1 ${autoRefresh ? "animate-spin" : ""}`} />
                {autoRefresh ? "Auto" : "Paused"}
              </Button>
              {isSuperuser && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsClearDialogOpen(true)}
                >
                  <Trash2 className="h-4 w-4 mr-1" />
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search messages..."
                className="pl-9"
              />
            </div>
            <Select value={levelFilter} onValueChange={(v) => setLevelFilter(v as LogLevel | "all")}>
              <SelectTrigger className="w-[140px]">
                <SelectValue placeholder="Level" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Levels</SelectItem>
                <SelectItem value="debug">Debug</SelectItem>
                <SelectItem value="info">Info</SelectItem>
                <SelectItem value="warning">Warning</SelectItem>
                <SelectItem value="error">Error</SelectItem>
                <SelectItem value="critical">Critical</SelectItem>
              </SelectContent>
            </Select>
            <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as LogCategory | "all")}>
              <SelectTrigger className="w-[160px]">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                <SelectItem value="health_check">Health Check</SelectItem>
                <SelectItem value="connection">Connection</SelectItem>
                <SelectItem value="command">Command</SelectItem>
                <SelectItem value="agent">Agent</SelectItem>
                <SelectItem value="auth">Auth</SelectItem>
                <SelectItem value="device">Device</SelectItem>
                <SelectItem value="backup">Backup</SelectItem>
                <SelectItem value="enrollment">Enrollment</SelectItem>
                <SelectItem value="settings">Settings</SelectItem>
                <SelectItem value="user">User</SelectItem>
                <SelectItem value="staging">Staging</SelectItem>
                <SelectItem value="netbox">NetBox</SelectItem>
                <SelectItem value="kea">Kea DHCP</SelectItem>
                <SelectItem value="romon">RoMON</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Logs table */}
          {logs.length === 0 ? (
            <div className="py-8 text-center">
              <ScrollText className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
              <p className="text-muted-foreground">No logs found</p>
              <p className="text-sm text-muted-foreground mt-1">
                {search || levelFilter !== "all" || categoryFilter !== "all"
                  ? "Try adjusting your filters"
                  : "System logs will appear here"}
              </p>
            </div>
          ) : (
            <>
              <div className="rounded-lg border border-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="w-10 p-3"></th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground w-[180px]">Time</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground w-[100px]">Level</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground w-[120px]">Category</th>
                      <th className="text-left p-3 text-xs font-medium text-muted-foreground">Message</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((log) => {
                      const level = log.level as LogLevel
                      const config = levelConfig[level] || levelConfig.info
                      const Icon = config.icon
                      const isExpanded = expandedRows.has(log.id)
                      const hasDetails = log.details && Object.keys(log.details).length > 0

                      return (
                        <Fragment key={log.id}>
                          <tr
                            className={`border-b border-border last:border-0 hover:bg-muted/20 ${
                              hasDetails ? "cursor-pointer" : ""
                            }`}
                            onClick={() => hasDetails && toggleRowExpand(log.id)}
                          >
                            <td className="p-3 text-center">
                              {hasDetails && (
                                isExpanded ? (
                                  <ChevronUp className="h-4 w-4 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="h-4 w-4 text-muted-foreground" />
                                )
                              )}
                            </td>
                            <td className="p-3">
                              <span className="text-sm text-muted-foreground font-mono">
                                {formatTime(log.created_at)}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium ${config.bg} ${config.color}`}>
                                <Icon className="h-3 w-3" />
                                {level.charAt(0).toUpperCase() + level.slice(1)}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className="text-sm text-muted-foreground">
                                {categoryLabels[log.category] || log.category}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className="text-sm">{log.message}</span>
                              {log.device_id && (
                                <span className="text-xs text-muted-foreground ml-2">
                                  (device #{log.device_id})
                                </span>
                              )}
                            </td>
                          </tr>
                          {isExpanded && hasDetails && (
                            <tr className="bg-muted/30">
                              <td colSpan={5} className="p-3">
                                <pre className="text-xs font-mono text-muted-foreground overflow-x-auto whitespace-pre-wrap">
                                  {formatDetails(log.details)}
                                </pre>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    Showing {page * PAGE_SIZE + 1} - {Math.min((page + 1) * PAGE_SIZE, total)} of {total}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(page - 1)}
                      disabled={page === 0}
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Prev
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      Page {page + 1} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setPage(page + 1)}
                      disabled={page >= totalPages - 1}
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

              {/* Last refresh indicator */}
              {lastRefresh && (
                <p className="text-xs text-muted-foreground text-right">
                  Last updated: {lastRefresh.toLocaleTimeString()}
                </p>
              )}
            </>
          )}
        </div>
      )}

      {/* Clear logs confirmation */}
      <AlertDialog open={isClearDialogOpen} onOpenChange={setIsClearDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clear All Logs</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete all system logs? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearLogs}
              disabled={isClearing}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isClearing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Clear All Logs
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
