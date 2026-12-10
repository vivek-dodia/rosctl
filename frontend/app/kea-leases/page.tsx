"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { useAuth } from "@/contexts/auth-context"
import { api, type KeaAlertsResponse, type KeaLeaseQuery, type KeaPrefixesResponse, type KeaPrefix, type KeaVendorClass } from "@/lib/api"
import { LEASE_SEARCH_HINT, LeaseTable } from "@/components/kea/lease-table"
import { MISPLACED_HINT, MISPLACED_LABEL } from "@/components/kea/shared"
import {
  Loader2, RefreshCw, Network, Building2, Users, Search, X, Router as RouterIcon,
  ArrowUpDown, ArrowUp, ArrowDown, Download, Play, AlertTriangle,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { formatDistanceToNow } from "date-fns"
import { Tile, UtilizationBar, facilityOf, utilizationTitle } from "@/components/kea/shared"

/**
 * Kea DHCP Leases: per-site CGNAT prefix usage.
 * Data is the snapshot written by the Kea sync (NetBox prefixes × active Kea leases, pool sizes
 * from the Kea configuration); nothing is queried live here. Sites not yet on DHCP show zero
 * leases and fill in as they migrate. Rows open the prefix page; site names open the site page.
 */

type SortKey = "site" | "prefix" | "pool" | "active" | "mikrotik" | "utilization" | "status"
type SortDir = "asc" | "desc"
const SORT_STORAGE_KEY = "rosctl_kea_leases_sort"
// Numeric columns start high→low (what you look for first); text columns A→Z
const DEFAULT_DIR: Record<SortKey, SortDir> = {
  site: "asc", prefix: "asc", status: "asc",
  pool: "desc", active: "desc", mikrotik: "desc", utilization: "desc",
}

/** Sort key for a CIDR: IPv4 as a number, then prefix length; IPv6 sorts after IPv4 by string */
function prefixSortValue(prefix: string): [number, number, string] {
  const [addr, len] = prefix.split("/")
  const parts = addr.split(".")
  if (parts.length === 4 && parts.every((x) => /^\d+$/.test(x))) {
    const n = parts.reduce((acc, oct) => acc * 256 + Number(oct), 0)
    return [n, Number(len) || 0, ""]
  }
  return [Number.MAX_SAFE_INTEGER, Number(len) || 0, prefix]
}

function compare(a: KeaPrefix, b: KeaPrefix, key: SortKey): number {
  switch (key) {
    case "site": {
      const sa = `${a.site_name ?? "~"}|${facilityOf(a) ?? ""}`
      const sb = `${b.site_name ?? "~"}|${facilityOf(b) ?? ""}`
      return sa.localeCompare(sb, undefined, { numeric: true }) || comparePrefix(a, b)
    }
    case "prefix": return comparePrefix(a, b)
    case "pool": return (a.pool_size ?? -1) - (b.pool_size ?? -1) || comparePrefix(a, b)
    case "active": return a.active_leases - b.active_leases || comparePrefix(a, b)
    case "mikrotik": return a.mikrotik_leases - b.mikrotik_leases || comparePrefix(a, b)
    case "utilization": return a.utilization - b.utilization || comparePrefix(a, b)
    case "status": return (a.status ?? "~").localeCompare(b.status ?? "~") || comparePrefix(a, b)
  }
}

function comparePrefix(a: KeaPrefix, b: KeaPrefix): number {
  const [na, la, sa] = prefixSortValue(a.prefix)
  const [nb, lb, sb] = prefixSortValue(b.prefix)
  return na - nb || la - lb || sa.localeCompare(sb)
}

function toCsv(rows: KeaPrefix[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
  const header = ["site", "facility", "prefix", "vlan", "status", "parent", "kea_subnet_id", "pool_size", "usable_addresses", "active_leases", "kea_assigned", "mikrotik_leases", "utilization_pct", "prefix_utilization_pct", "description", "last_synced_at"]
  const lines = rows.map((p) => [
    p.site_name, facilityOf(p), p.prefix, p.vlan, p.status, p.is_container ? "yes" : "no", p.kea_subnet_id, p.pool_size,
    p.total_addresses, p.active_leases, p.assigned_addresses, p.mikrotik_leases, p.utilization, p.prefix_utilization, p.description, p.last_synced_at,
  ].map(esc).join(","))
  return [header.join(","), ...lines].join("\n")
}

function SortableHead({ label, col, sortKey, sortDir, onSort, align = "left" }: {
  label: string; col: SortKey; sortKey: SortKey; sortDir: SortDir; onSort: (k: SortKey) => void; align?: "left" | "right"
}) {
  const active = sortKey === col
  const Icon = !active ? ArrowUpDown : sortDir === "asc" ? ArrowUp : ArrowDown
  return (
    <TableHead className={cn(align === "right" && "text-right")}>
      <button
        type="button"
        onClick={() => onSort(col)}
        aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
        className={cn(
          "inline-flex items-center gap-1 hover:text-foreground transition-colors select-none",
          active ? "text-foreground" : "text-muted-foreground",
          align === "right" && "flex-row-reverse",
        )}
        title={`Sort by ${label.toLowerCase()}`}
      >
        {label}
        <Icon className={cn("h-3.5 w-3.5", !active && "opacity-50")} />
      </button>
    </TableHead>
  )
}

function KeaLeasesContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { canManageDevices } = useAuth()
  const [data, setData] = useState<KeaPrefixesResponse | null>(null)
  const [alerts, setAlerts] = useState<KeaAlertsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [syncMessage, setSyncMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The search lives in the URL (?q=) so it can be bookmarked, shared and reached from Cmd+K
  const urlQuery = searchParams.get("q") ?? ""
  const [search, setSearch] = useState(urlQuery)
  const writtenQuery = useRef(urlQuery)   // what this page last put in the URL
  useEffect(() => {
    const handle = setTimeout(() => {
      const q = search.trim()
      if (q === writtenQuery.current) return
      writtenQuery.current = q
      router.replace(q ? `/kea-leases?q=${encodeURIComponent(q)}` : "/kea-leases", { scroll: false })
    }, 300)
    return () => clearTimeout(handle)
  }, [search, router])
  // A ?q= that did not come from typing here (a link, Cmd+K, back/forward) replaces the box's text
  useEffect(() => {
    if (urlQuery !== writtenQuery.current) {
      writtenQuery.current = urlQuery
      setSearch(urlQuery)
    }
  }, [urlQuery])
  const [leaseVendorClass, setLeaseVendorClass] = useState<KeaVendorClass | null>(null)
  const searchLeases = useCallback((params: KeaLeaseQuery) => api.searchKeaLeases(params), [])
  const [showContainers, setShowContainers] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>("site")
  const [sortDir, setSortDir] = useState<SortDir>("asc")

  // Remember the chosen sort per browser
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(SORT_STORAGE_KEY) || "null")
      if (saved && saved.key in DEFAULT_DIR && (saved.dir === "asc" || saved.dir === "desc")) {
        setSortKey(saved.key); setSortDir(saved.dir)
      }
    } catch { /* ignore */ }
  }, [])

  const handleSort = (key: SortKey) => {
    const nextDir: SortDir = key === sortKey ? (sortDir === "asc" ? "desc" : "asc") : DEFAULT_DIR[key]
    setSortKey(key); setSortDir(nextDir)
    try { localStorage.setItem(SORT_STORAGE_KEY, JSON.stringify({ key, dir: nextDir })) } catch { /* ignore */ }
  }

  const fetchData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      // The table must render even if the alerts call fails; alerts are an overlay, not the page
      const [prefixes, alertResult] = await Promise.all([api.getKeaPrefixes(), Promise.allSettled([api.getKeaAlerts()])])
      setData(prefixes)
      setAlerts(alertResult[0].status === "fulfilled" ? alertResult[0].value : null)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Kea lease data")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchData(false)
  }

  // Runs the Kea sync (same as Settings → Fetch Now) and reloads the snapshot
  const handleSyncNow = async () => {
    setSyncing(true)
    setSyncMessage(null)
    try {
      const r = await api.fetchKeaLeases()
      setSyncMessage({ ok: r.success, text: r.message })
      if (r.success) await fetchData(false)
    } catch (err) {
      setSyncMessage({ ok: false, text: err instanceof Error ? err.message : "Sync failed" })
    } finally {
      setSyncing(false)
    }
  }

  const visible = useMemo(() => {
    const rows = (data?.prefixes ?? []).filter((p: KeaPrefix) => showContainers || !p.is_container)
    // Every word has to match, like the lease search the same box drives
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    const filtered = words.length === 0 ? rows : rows.filter((p: KeaPrefix) => words.every((q) =>
      p.prefix.toLowerCase().includes(q) ||
      p.site_name?.toLowerCase().includes(q) ||
      p.description?.toLowerCase().includes(q) ||
      p.vlan?.toLowerCase().includes(q) ||
      (facilityOf(p) ?? "").includes(q)
    ))
    const sorted = [...filtered].sort((a, b) => compare(a, b, sortKey))
    return sortDir === "asc" ? sorted : sorted.reverse()
  }, [data, search, showContainers, sortKey, sortDir])

  const containerCount = useMemo(() => (data?.prefixes ?? []).filter((p) => p.is_container).length, [data])

  const handleExport = () => {
    const blob = new Blob([toCsv(visible)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `kea-prefix-usage-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const summary = data?.summary

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* Header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Kea DHCP Leases</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  Active lease usage per site CGNAT prefix
                  {summary?.last_synced_at && ` · synced ${formatDistanceToNow(new Date(summary.last_synced_at), { addSuffix: true })}`}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {/* One search box for leases and prefixes */}
                <div className="relative" title={LEASE_SEARCH_HINT}>
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search leases and prefixes..."
                    aria-label="Search leases and prefixes"
                    className="h-8 w-72 pl-9 pr-8 bg-secondary rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {canManageDevices && (
                  <Button variant="outline" size="sm" onClick={handleSyncNow} disabled={syncing} title="Fetch leases from Kea and prefixes from NetBox now">
                    {syncing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                    Sync now
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => router.push("/kea-leases/relays")} title="DHCP relays and switch ports from option 82">
                  <Network className="h-4 w-4 mr-2" />
                  Relays
                </Button>
                <Button variant="outline" size="sm" onClick={handleExport} disabled={!data || visible.length === 0} title="Download the current view as CSV">
                  <Download className="h-4 w-4 mr-2" />
                  CSV
                </Button>
                <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
                  Refresh
                </Button>
              </div>
            </div>

            {syncMessage && (
              <div className={cn("px-4 py-2 rounded-lg text-sm flex items-center justify-between gap-3", syncMessage.ok ? "bg-secondary text-foreground" : "bg-destructive/10 text-destructive")}>
                <span>{syncMessage.text}</span>
                <button type="button" onClick={() => setSyncMessage(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
            )}

            {/* Sync health: a dead Kea connection must not look like a quiet network */}
            {data && !data.sync.enabled && (
              <div className="px-4 py-2 rounded-lg text-sm bg-secondary text-muted-foreground flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                The Kea integration is disabled; this snapshot will not refresh. Enable it under Settings → Kea DHCP Integration.
              </div>
            )}
            {data && data.sync.enabled && (data.sync.stale || data.sync.last_error) && (
              <div className="px-4 py-2 rounded-lg text-sm bg-yellow-500/10 text-yellow-700 dark:text-yellow-400 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  {data.sync.last_error ? (
                    <>
                      <span className="font-medium">Last sync failed</span>
                      {data.sync.last_failure_at && ` ${formatDistanceToNow(new Date(data.sync.last_failure_at), { addSuffix: true })}`}
                      : {data.sync.last_error}
                    </>
                  ) : (
                    <span className="font-medium">Snapshot is stale</span>
                  )}
                  <span className="text-muted-foreground">
                    {" · "}
                    {data.sync.last_success_at
                      ? `last successful sync ${formatDistanceToNow(new Date(data.sync.last_success_at), { addSuffix: true })}`
                      : "no successful sync yet"}
                    {` · interval ${data.sync.interval_minutes} min`}
                  </span>
                </div>
              </div>
            )}

            {/* Needs attention: pools near capacity, infrastructure inside customer pools */}
            {alerts && alerts.capacity.length > 0 && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm">
                <div className="flex items-center gap-2 font-medium text-red-600 dark:text-red-400">
                  <AlertTriangle className="h-4 w-4" />
                  {alerts.capacity.length} pool{alerts.capacity.length === 1 ? "" : "s"} at or above {alerts.warn_pct}%
                </div>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                  {alerts.capacity.map((a) => (
                    <li key={a.prefix_id}>
                      <button
                        type="button"
                        onClick={() => router.push(`/kea-leases/${a.prefix_id}`)}
                        className="w-full text-left flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-background/60"
                      >
                        <span className="truncate"><code>{a.prefix}</code>{a.site_name && <span className="text-muted-foreground"> · {a.site_name}</span>}</span>
                        <span className={cn("tabular-nums font-medium shrink-0", a.level === "critical" ? "text-red-600 dark:text-red-400" : "text-yellow-700 dark:text-yellow-400")}>
                          {a.utilization.toFixed(1)}% <span className="text-muted-foreground font-normal">({a.active_leases}/{a.capacity})</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {alerts && alerts.misplaced.length > 0 && (
              <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/5 px-4 py-3 text-sm">
                <div className="flex items-center gap-2 font-medium text-yellow-700 dark:text-yellow-400">
                  <AlertTriangle className="h-4 w-4" />
                  {alerts.misplaced.length} infrastructure lease{alerts.misplaced.length === 1 ? "" : "s"} inside customer pools
                </div>
                <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                  {alerts.misplaced.slice(0, 10).map((m) => (
                    <li key={m.lease_id}>
                      <button
                        type="button"
                        onClick={() => router.push(`/kea-leases/${m.prefix_id}`)}
                        title={MISPLACED_HINT[m.reason]}
                        className="w-full text-left flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-background/60"
                      >
                        <span className="truncate">
                          <span className="font-medium">{m.hostname || m.mac}</span>
                          <span className="text-muted-foreground"> · <code>{m.ip_address}</code> in <code>{m.prefix}</code>{m.site_name && ` · ${m.site_name}`}</span>
                        </span>
                        <span className="text-xs text-muted-foreground shrink-0">{MISPLACED_LABEL[m.reason]}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {alerts.misplaced.length > 10 && <p className="mt-1 text-xs text-muted-foreground">and {alerts.misplaced.length - 10} more — open the affected prefixes to see them all</p>}
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-foreground" />
              </div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button onClick={() => fetchData()} className="mt-4 text-sm text-foreground hover:underline">Try again</button>
              </div>
            ) : data && summary ? (
              <>
                {/* Summary tiles (leaf pools only; parent prefixes excluded) */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <Tile icon={Building2} label="Sites with CGNAT pools" value={String(summary.sites)} sub={`${summary.sites_with_leases} with active leases`} />
                  <Tile
                    icon={Network}
                    label="Pools"
                    value={String(summary.prefixes)}
                    sub={`${summary.pool_addresses.toLocaleString()} pool addresses${summary.prefixes_without_subnet > 0 ? ` · ${summary.prefixes_without_subnet} not on DHCP yet` : ""}`}
                    title={`${summary.total_addresses.toLocaleString()} usable hosts across the prefixes; the pool figure is what Kea can actually hand out`}
                  />
                  <Tile
                    icon={Users}
                    label="Active leases"
                    value={summary.active_leases.toLocaleString()}
                    sub={`${summary.utilization.toFixed(1)}% of pool space${summary.unpooled_leases > 0 ? ` · ${summary.unpooled_leases} outside any pool` : ""}`}
                    title="Active, unexpired Kea leases ÷ addresses in the Kea pools"
                  />
                  <Tile icon={RouterIcon} label="MikroTik leases" value={summary.mikrotik_leases.toLocaleString()} sub="by vendor OUI — likely CPEs" />
                </div>

                {/* Leases matching the header search box, above the prefixes it also filters */}
                {search.trim().length >= 2 && (
                  <LeaseTable
                    load={searchLeases}
                    query={search}
                    onQueryChange={setSearch}
                    title="Matching leases"
                    vendorClass={leaseVendorClass}
                    onVendorClassChange={setLeaseVendorClass}
                    showPrefix
                    exportName="search"
                  />
                )}

                {/* Table */}
                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center justify-between gap-4 flex-wrap">
                    <div className="flex items-center gap-3 flex-wrap">
                      <h3 className="text-sm font-medium">Per-site prefix usage ({visible.length})</h3>
                      {containerCount > 0 && (
                        <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
                          <input type="checkbox" className="h-3.5 w-3.5" checked={showContainers} onChange={(e) => setShowContainers(e.target.checked)} />
                          show {containerCount} parent prefix{containerCount === 1 ? "" : "es"} (not in totals)
                        </label>
                      )}
                    </div>
                  </div>

                  {data.prefixes.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground text-sm space-y-2">
                      <p>No CGNAT prefixes tracked yet.</p>
                      <p>
                        Set the <span className="text-foreground">NetBox CGNAT prefix role</span> under Settings → Kea DHCP Integration
                        and run a sync; prefixes with that role appear here with their lease usage.
                      </p>
                    </div>
                  ) : visible.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground text-sm">No prefixes match &ldquo;{search}&rdquo;</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <SortableHead label="Site / Facility" col="site" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                          <SortableHead label="Prefix" col="prefix" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                          <SortableHead label="Pool" col="pool" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="right" />
                          <SortableHead label="Active leases" col="active" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="right" />
                          <SortableHead label="MikroTik" col="mikrotik" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} align="right" />
                          <SortableHead label="Utilization" col="utilization" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                          <SortableHead label="Status" col="status" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {visible.map((p: KeaPrefix) => (
                          <TableRow
                            key={p.id}
                            className={cn("cursor-pointer", p.is_container && "opacity-70")}
                            onClick={() => router.push(`/kea-leases/${p.id}`)}
                            title="Open this prefix: lease history, vendors, MACs"
                          >
                            <TableCell>
                              <div className="font-medium flex items-center gap-2">
                                {p.site_name ? (
                                  <button
                                    type="button"
                                    onClick={(e) => { e.stopPropagation(); router.push(`/kea-leases/site/${encodeURIComponent(p.site_name!)}`) }}
                                    className="hover:underline text-left"
                                    title="Open this site: all prefixes, summed history"
                                  >
                                    {p.site_name}
                                  </button>
                                ) : <span className="text-muted-foreground">No site</span>}
                                {facilityOf(p) && <span className="text-xs px-1.5 py-0.5 rounded bg-muted text-foreground font-normal">Facility {facilityOf(p)}</span>}
                                {p.is_container && <span className="text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-normal">parent</span>}
                              </div>
                              {p.description && <div className="text-xs text-muted-foreground truncate max-w-[320px]" title={p.description}>{p.description}</div>}
                            </TableCell>
                            <TableCell>
                              <code className="text-sm">{p.prefix}</code>
                              {p.vlan && <div className="text-xs text-muted-foreground">{p.vlan}</div>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground" title={p.pool_size != null ? `Kea subnet ${p.kea_subnet_id}: ${p.pool_size} pool addresses of ${p.total_addresses} usable` : `${p.total_addresses} usable hosts; no Kea subnet for this prefix`}>
                              {p.pool_size != null ? p.pool_size.toLocaleString() : <span className="text-xs">— / {p.total_addresses}</span>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums font-medium">
                              {p.active_leases.toLocaleString()}
                              {p.kea_subnet_id == null && !p.is_container && <span className="ml-2 text-xs text-muted-foreground">not on DHCP yet</span>}
                              {p.is_container && <span className="ml-2 text-xs text-muted-foreground" title="Leases inside this prefix that fall in no child prefix">outside children</span>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">{p.mikrotik_leases.toLocaleString()}</TableCell>
                            <TableCell><UtilizationBar pct={p.utilization} title={utilizationTitle(p)} /></TableCell>
                            <TableCell>
                              <span className="text-xs px-1.5 py-0.5 bg-muted text-foreground rounded-full capitalize">{p.status || "-"}</span>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  )
}

// useSearchParams() must sit under a Suspense boundary for static prerendering (same pattern as /devices)
export default function KeaLeasesPage() {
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
      <KeaLeasesContent />
    </Suspense>
  )
}
