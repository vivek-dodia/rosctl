"use client"

import { Suspense, useEffect, useState, useCallback, useRef, useMemo } from "react"
import { useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { DevicesTable, ColumnId, DEFAULT_VISIBLE_COLUMNS, DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/components/devices-table"
import { DevicesToolbar } from "@/components/devices-toolbar"
import { api, Device, DeviceSortKey, Site } from "@/lib/api"
import { sortRoleFilterValues } from "@/lib/device-roles"
import { useAuth } from "@/contexts/auth-context"
import { Loader2, RefreshCw } from "lucide-react"

const COLUMNS_STORAGE_KEY = "rosctl_devices_columns"
const VIEW_STORAGE_KEY = "rosctl_devices_view" // page size + sort, per browser

function loadView(): { pageSize: number; sortKey: DeviceSortKey; sortDir: "asc" | "desc" } {
  const fallback = { pageSize: DEFAULT_PAGE_SIZE, sortKey: "name" as DeviceSortKey, sortDir: "asc" as const }
  if (typeof window === "undefined") return fallback
  try {
    const saved = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) || "null")
    if (!saved) return fallback
    return {
      pageSize: (PAGE_SIZES as readonly number[]).includes(saved.pageSize) ? saved.pageSize : fallback.pageSize,
      sortKey: typeof saved.sortKey === "string" ? saved.sortKey : fallback.sortKey,
      sortDir: saved.sortDir === "desc" ? "desc" : "asc",
    }
  } catch {
    return fallback
  }
}

function DevicesContent() {
  const { isAuthenticated } = useAuth()
  const searchParams = useSearchParams()
  const [devices, setDevices] = useState<Device[]>([])
  const [total, setTotal] = useState(0)
  const [roleCounts, setRoleCounts] = useState<Record<string, number>>({})
  const [page, setPage] = useState(0)
  const [view, setView] = useState(loadView)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCheckingStatus, setIsCheckingStatus] = useState(false)
  const isCheckingRef = useRef(false)
  const [lastStatusCheck, setLastStatusCheck] = useState<Date | null>(null)
  const statusCheckInterval = useRef<NodeJS.Timeout | null>(null)
  const relativeTimeInterval = useRef<NodeJS.Timeout | null>(null)

  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>(searchParams.get("status") || "all")
  const siteParam = searchParams.get("site")
  const [siteFilter, setSiteFilter] = useState<number | null>(siteParam ? parseInt(siteParam) : null)
  const [sites, setSites] = useState<Site[]>([])
  const [selectedDevices, setSelectedDevices] = useState<number[]>([])
  const [roleFilter, setRoleFilter] = useState<string>(searchParams.get("role") || "all")

  // Column visibility with localStorage persistence
  const [visibleColumns, setVisibleColumns] = useState<ColumnId[]>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem(COLUMNS_STORAGE_KEY)
      if (saved) {
        try {
          return JSON.parse(saved) as ColumnId[]
        } catch {
          return DEFAULT_VISIBLE_COLUMNS
        }
      }
    }
    return DEFAULT_VISIBLE_COLUMNS
  })

  const handleColumnsChange = useCallback((columns: ColumnId[]) => {
    setVisibleColumns(columns)
    localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(columns))
  }, [])

  // Debounce the search box so typing does not fire a request per keystroke
  const [debouncedSearch, setDebouncedSearch] = useState("")
  useEffect(() => {
    const handle = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300)
    return () => clearTimeout(handle)
  }, [searchQuery])

  // Any filter or sort change goes back to the first page
  useEffect(() => { setPage(0) }, [statusFilter, siteFilter, debouncedSearch, roleFilter, view.sortKey, view.sortDir, view.pageSize])

  const updateView = useCallback((patch: Partial<typeof view>) => {
    setView((prev) => {
      const next = { ...prev, ...patch }
      try { localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [])

  const fetchDevices = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      const result = await api.getDevices({
        skip: page * view.pageSize,
        limit: view.pageSize,
        status_filter: statusFilter !== "all" ? statusFilter : undefined,
        site_id: siteFilter ?? undefined,
        search: debouncedSearch || undefined,
        role: roleFilter !== "all" ? roleFilter : undefined,
        sort: view.sortKey,
        order: view.sortDir,
      })
      setDevices(result.devices)
      setTotal(result.total)
      setRoleCounts(result.role_counts ?? {})
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch devices")
    } finally {
      setLoading(false)
    }
  }, [page, view.pageSize, view.sortKey, view.sortDir, statusFilter, siteFilter, debouncedSearch, roleFilter])

  const fetchSites = useCallback(async () => {
    try {
      const result = await api.getSites()
      setSites(result.sites)
    } catch (err) {
      console.error("Failed to fetch sites:", err)
    }
  }, [])

  const checkStatus = useCallback(async () => {
    if (isCheckingRef.current) return
    isCheckingRef.current = true
    setIsCheckingStatus(true)
    try {
      // Use fast GET endpoint that reads from DB (updated by background health scheduler)
      const result = await api.getDevicesStatus()
      // Update device statuses in place
      setDevices(prev => prev.map(device => {
        const statusUpdate = result.statuses.find(s => s.id === device.id)
        if (statusUpdate) {
          return {
            ...device,
            status: statusUpdate.status,
            last_seen: statusUpdate.last_seen,
          }
        }
        return device
      }))
      setLastStatusCheck(new Date())
    } catch (err) {
      console.error("Failed to check device status:", err)
    } finally {
      isCheckingRef.current = false
      setIsCheckingStatus(false)
    }
  }, [])

  // Roles for the dropdown come from the server's counts over the current view (not just this page);
  // "unassigned" last so a dashboard drill-down to ?role=unassigned stays visible and re-selectable
  const uniqueRoles = useMemo(() => {
    const roles = sortRoleFilterValues(roleCounts) // exact NetBox role names, most common first
    if (roleFilter !== "all" && !roles.includes(roleFilter)) roles.push(roleFilter)
    return roles
  }, [roleCounts, roleFilter])
  const viewTotal = useMemo(() => Object.values(roleCounts).reduce((a, b) => a + b, 0), [roleCounts])

  // Format relative time for last status check
  const formatRelativeTime = useCallback((date: Date) => {
    const seconds = Math.floor((Date.now() - date.getTime()) / 1000)
    if (seconds < 5) return "just now"
    if (seconds < 60) return `${seconds}s ago`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    return `${hours}h ago`
  }, [])

  // Update relative time display every 30 seconds (not every second)
  const [, forceUpdate] = useState(0)
  useEffect(() => {
    if (!lastStatusCheck) return
    relativeTimeInterval.current = setInterval(() => forceUpdate(n => n + 1), 30000)
    return () => {
      if (relativeTimeInterval.current) clearInterval(relativeTimeInterval.current)
    }
  }, [lastStatusCheck])

  useEffect(() => {
    if (!isAuthenticated) return
    fetchDevices()
    fetchSites()
  }, [isAuthenticated, fetchDevices, fetchSites])

  // Start status polling after initial load, pause when tab is hidden
  useEffect(() => {
    if (loading || devices.length === 0) return

    // Check status immediately on first load
    checkStatus()

    const startPolling = () => {
      if (!statusCheckInterval.current) {
        statusCheckInterval.current = setInterval(checkStatus, 15000)
      }
    }

    const stopPolling = () => {
      if (statusCheckInterval.current) {
        clearInterval(statusCheckInterval.current)
        statusCheckInterval.current = null
      }
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        checkStatus()
        startPolling()
      }
    }

    startPolling()
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      stopPolling()
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, devices.length])


  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">Devices</h1>
                  <div className="w-3 h-3 flex items-center justify-center">
                    <RefreshCw
                      className={`h-3 w-3 text-muted-foreground/50 transition-opacity duration-500 ${
                        isCheckingStatus ? "animate-spin opacity-100" : "opacity-0"
                      }`}
                      style={{ animationDuration: "2s" }}
                    />
                  </div>
                </div>
                <p className="text-sm font-medium text-muted-foreground">
                  {total.toLocaleString()}{roleFilter !== "all" && viewTotal !== total ? ` of ${viewTotal.toLocaleString()}` : ""} device{total !== 1 ? "s" : ""} managed
                  {lastStatusCheck && (
                    <span className="text-muted-foreground/60"> · Updated {formatRelativeTime(lastStatusCheck)}</span>
                  )}
                </p>
              </div>
            </div>

            <DevicesToolbar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
              siteFilter={siteFilter}
              onSiteChange={setSiteFilter}
              sites={sites}
              roleFilter={roleFilter}
              onRoleChange={setRoleFilter}
              roles={uniqueRoles}
              selectedCount={selectedDevices.length}
              onBulkAction={(action) => console.log(action, selectedDevices)}
              onDeviceAdded={() => { fetchDevices(); fetchSites(); }}
              visibleColumns={visibleColumns}
              onColumnsChange={handleColumnsChange}
            />

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-foreground" />
              </div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button
                  onClick={() => fetchDevices()}
                  className="mt-4 text-sm text-foreground hover:underline"
                >
                  Try again
                </button>
              </div>
            ) : devices.length === 0 ? (
              <div className="bg-card rounded-lg p-12 text-center">
                <p className="text-muted-foreground mb-2">{total === 0 && viewTotal === 0 && !debouncedSearch ? "No devices found" : "No devices match these filters"}</p>
                <p className="text-sm text-muted-foreground">
                  {total === 0 && viewTotal === 0 && !debouncedSearch ? 'Click "Add Device" to add your first RouterOS device' : "Clear the search or filters to see more."}
                </p>
              </div>
            ) : (
              <DevicesTable
                devices={devices}
                total={total}
                page={page}
                pageSize={view.pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => updateView({ pageSize: size })}
                sortKey={view.sortKey}
                sortDir={view.sortDir}
                onSortChange={(key, dir) => updateView({ sortKey: key, sortDir: dir })}
                selectedDevices={selectedDevices}
                onSelectionChange={setSelectedDevices}
                visibleColumns={visibleColumns}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}

export default function DevicesPage() {
  return (
    <Suspense fallback={
      <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
        <Header />
        <div className="h-full overflow-y-auto no-scrollbar">
          <main className="flex gap-4 p-4 pt-14 min-h-full">
            <Sidebar />
            <div className="flex-1 flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-foreground" />
            </div>
          </main>
        </div>
      </div>
    }>
      <DevicesContent />
    </Suspense>
  )
}
