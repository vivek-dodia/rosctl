"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { api, type KeaPrefixesResponse, type KeaPrefix } from "@/lib/api"
import { Loader2, RefreshCw, Network, Building2, Users, Search, X, Router as RouterIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import { formatDistanceToNow } from "date-fns"

/**
 * Kea DHCP Leases: per-site CGNAT prefix usage.
 * Data is the snapshot written by the Kea sync (NetBox prefixes × active Kea leases); nothing is
 * queried live here. Sites not yet on DHCP show zero leases and fill in as they migrate.
 */

function utilizationTone(pct: number): string {
  if (pct >= 90) return "bg-red-500"
  if (pct >= 70) return "bg-yellow-500"
  return "bg-emerald-500"
}

function UtilizationBar({ pct }: { pct: number }) {
  return (
    <div className="flex items-center gap-2 min-w-[140px]">
      <div className="h-1.5 flex-1 bg-muted rounded-full overflow-hidden">
        <div className={cn("h-full transition-all", utilizationTone(pct))} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground w-12 text-right">{pct.toFixed(1)}%</span>
    </div>
  )
}

function Tile({ icon: Icon, label, value, sub }: { icon: React.ElementType; label: string; value: string; sub?: string }) {
  return (
    <div className="bg-card rounded-lg border border-border p-4">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-muted">
          <Icon className="h-5 w-5 text-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold">{value}</p>
          {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
        </div>
      </div>
    </div>
  )
}

export default function KeaLeasesPage() {
  const router = useRouter()
  const [data, setData] = useState<KeaPrefixesResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")

  const fetchData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      setData(await api.getKeaPrefixes())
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

  const filtered = useMemo(() => {
    const rows = data?.prefixes ?? []
    if (!search) return rows
    const q = search.toLowerCase()
    return rows.filter((p: KeaPrefix) =>
      p.prefix.toLowerCase().includes(q) ||
      p.site_name?.toLowerCase().includes(q) ||
      p.description?.toLowerCase().includes(q)
    )
  }, [data, search])

  const summary = data?.summary

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* Header */}
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Kea DHCP Leases</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  Active lease usage per site CGNAT prefix
                  {summary?.last_synced_at && ` · synced ${formatDistanceToNow(new Date(summary.last_synced_at), { addSuffix: true })}`}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={handleRefresh} disabled={refreshing}>
                <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
                Refresh
              </Button>
            </div>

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
                {/* Summary tiles */}
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <Tile icon={Building2} label="Sites with CGNAT prefixes" value={String(summary.sites)} sub={`${summary.sites_with_leases} with active leases`} />
                  <Tile icon={Network} label="Prefixes" value={String(summary.prefixes)} sub={`${summary.total_addresses.toLocaleString()} usable addresses`} />
                  <Tile icon={Users} label="Active leases" value={summary.active_leases.toLocaleString()} sub={`${summary.utilization.toFixed(1)}% of all prefixes`} />
                  <Tile icon={RouterIcon} label="MikroTik leases" value={summary.mikrotik_leases.toLocaleString()} sub="by vendor OUI — likely CPEs" />
                </div>

                {/* Table */}
                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center justify-between gap-4">
                    <h3 className="text-sm font-medium">Per-site prefix usage ({filtered.length}{search && ` of ${data.prefixes.length}`})</h3>
                    <div className="relative max-w-xs w-full">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <input
                        type="text"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search site or prefix..."
                        className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
                      />
                      {search && (
                        <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                          <X className="h-4 w-4" />
                        </button>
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
                  ) : filtered.length === 0 ? (
                    <div className="p-8 text-center text-muted-foreground text-sm">No prefixes match "{search}"</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Site</TableHead>
                          <TableHead>Prefix</TableHead>
                          <TableHead className="text-right">Usable</TableHead>
                          <TableHead className="text-right">Active leases</TableHead>
                          <TableHead className="text-right">MikroTik</TableHead>
                          <TableHead>Utilization</TableHead>
                          <TableHead>Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filtered.map((p: KeaPrefix) => (
                          <TableRow
                            key={p.id}
                            className={cn(p.site_id && "cursor-pointer")}
                            onClick={() => p.site_id && router.push(`/devices?site=${p.site_id}`)}
                            title={p.site_id ? "Open this site's devices" : undefined}
                          >
                            <TableCell>
                              <div className="font-medium">{p.site_name || <span className="text-muted-foreground">No site</span>}</div>
                              {p.description && <div className="text-xs text-muted-foreground truncate max-w-[280px]">{p.description}</div>}
                            </TableCell>
                            <TableCell><code className="text-sm">{p.prefix}</code></TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">{p.total_addresses.toLocaleString()}</TableCell>
                            <TableCell className="text-right tabular-nums font-medium">
                              {p.active_leases.toLocaleString()}
                              {p.active_leases === 0 && <span className="ml-2 text-xs text-muted-foreground">not on DHCP yet</span>}
                            </TableCell>
                            <TableCell className="text-right tabular-nums text-muted-foreground">{p.mikrotik_leases.toLocaleString()}</TableCell>
                            <TableCell><UtilizationBar pct={p.utilization} /></TableCell>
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
