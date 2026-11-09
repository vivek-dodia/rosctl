"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { ArrowLeft, Loader2, Network, RefreshCw, Router as RouterIcon, Users } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api, type KeaHistoryRange, type KeaLeaseQuery, type KeaPrefix, type KeaSiteDetail, type KeaVendorClass } from "@/lib/api"
import { LeaseHistoryChart } from "@/components/kea/lease-history-chart"
import { LeaseTable } from "@/components/kea/lease-table"
import { VendorBreakdown } from "@/components/kea/vendor-breakdown"
import { Tile, UtilizationBar, facilityOf, utilizationTitle } from "@/components/kea/shared"
import { cn } from "@/lib/utils"

/**
 * One NetBox site: its CGNAT prefixes, the summed lease history, vendor split and every lease.
 * Keyed by site name because most NetBox sites have no rosctl site row.
 */
export default function KeaSitePage() {
  const params = useParams<{ name: string }>()
  const router = useRouter()
  const siteName = useMemo(() => {
    try { return decodeURIComponent(params.name) } catch { return params.name }
  }, [params.name])
  const [detail, setDetail] = useState<KeaSiteDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vendorClass, setVendorClass] = useState<KeaVendorClass | null>(null)

  const fetchDetail = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      setDetail(await api.getKeaSite(siteName))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load site")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [siteName])

  useEffect(() => { fetchDetail() }, [fetchDetail])

  const loadHistory = useCallback((range: KeaHistoryRange) => api.getKeaSiteHistory(siteName, range), [siteName])
  const loadLeases = useCallback((q: KeaLeaseQuery) => api.getKeaSiteLeases(siteName, q), [siteName])

  const summary = detail?.summary
  const leaves = useMemo(() => (detail?.prefixes ?? []).filter((p) => !p.is_container), [detail])
  const parents = useMemo(() => (detail?.prefixes ?? []).filter((p) => p.is_container), [detail])
  const facilities = useMemo(() => Array.from(new Set(leaves.map(facilityOf).filter(Boolean))) as string[], [leaves])

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <Link href="/kea-leases" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5" />Kea DHCP</Link>
                <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2 flex-wrap">
                  {detail?.site_name ?? siteName}
                  {facilities.length > 0 && facilities.length <= 6 && facilities.map((f) => (
                    <span key={f} className="text-xs px-1.5 py-0.5 rounded bg-muted font-normal">Facility {f}</span>
                  ))}
                  {facilities.length > 6 && <span className="text-xs px-1.5 py-0.5 rounded bg-muted font-normal">{facilities.length} facilities</span>}
                </h1>
                {summary && (
                  <p className="text-sm text-muted-foreground">
                    {summary.prefixes} CGNAT pool{summary.prefixes === 1 ? "" : "s"}
                    {parents.length > 0 && ` + ${parents.length} parent prefix${parents.length === 1 ? "" : "es"}`}
                    {summary.last_synced_at && ` · synced ${formatDistanceToNow(new Date(summary.last_synced_at), { addSuffix: true })}`}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                {detail?.site_id && (
                  <Button variant="outline" size="sm" onClick={() => router.push(`/devices?site=${detail.site_id}`)}>
                    <Users className="h-4 w-4 mr-2" />Devices
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => { setRefreshing(true); fetchDetail(false) }} disabled={refreshing}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
                  Refresh
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button onClick={() => fetchDetail()} className="mt-4 text-sm hover:underline">Try again</button>
              </div>
            ) : detail && summary ? (
              <>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <div className="bg-card rounded-lg border border-border p-4 lg:col-span-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm text-muted-foreground">Utilization</p>
                        <p className="text-2xl font-semibold">{summary.utilization.toFixed(1)}%</p>
                      </div>
                      <div className="text-right text-xs text-muted-foreground">
                        <p><span className="text-foreground font-medium">{summary.active_leases.toLocaleString()}</span> active leases</p>
                        <p>of <span className="text-foreground font-medium">{summary.pool_addresses.toLocaleString()}</span> pool addresses</p>
                        {summary.unpooled_leases > 0 && <p>{summary.unpooled_leases} outside any pool</p>}
                      </div>
                    </div>
                    <div className="mt-3"><UtilizationBar pct={summary.utilization} /></div>
                  </div>
                  <Tile
                    icon={Network}
                    label="Pools"
                    value={String(summary.prefixes)}
                    sub={summary.prefixes_without_subnet > 0 ? `${summary.prefixes_without_subnet} not on DHCP yet` : `${summary.total_addresses.toLocaleString()} usable in the prefixes`}
                  />
                  <Tile icon={RouterIcon} label="MikroTik leases" value={summary.mikrotik_leases.toLocaleString()} sub="by vendor OUI — likely CPEs" />
                </div>

                <LeaseHistoryChart title={`Active leases across ${detail.site_name}`} load={loadHistory} />

                {/* Prefix list */}
                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border"><h3 className="text-sm font-medium">Prefixes ({detail.prefixes.length})</h3></div>
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Prefix</TableHead>
                        <TableHead className="text-right">Pool</TableHead>
                        <TableHead className="text-right">Active</TableHead>
                        <TableHead className="text-right">MikroTik</TableHead>
                        <TableHead>Utilization</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.prefixes.map((p: KeaPrefix) => (
                        <TableRow key={p.id} className={cn("cursor-pointer", p.is_container && "opacity-70")} onClick={() => router.push(`/kea-leases/${p.id}`)}>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <code className="text-sm">{p.prefix}</code>
                              {facilityOf(p) && <span className="text-xs px-1.5 py-0.5 rounded bg-muted">Facility {facilityOf(p)}</span>}
                              {p.is_container && <span className="text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">parent</span>}
                            </div>
                            {(p.vlan || p.description) && <div className="text-xs text-muted-foreground truncate max-w-[360px]">{p.vlan || p.description}</div>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {p.pool_size != null ? p.pool_size.toLocaleString() : <span title="No Kea subnet for this prefix">—</span>}
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-medium">{p.active_leases.toLocaleString()}</TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">{p.mikrotik_leases.toLocaleString()}</TableCell>
                          <TableCell><UtilizationBar pct={p.utilization} title={utilizationTitle(p)} /></TableCell>
                          <TableCell><span className="text-xs px-1.5 py-0.5 bg-muted rounded-full capitalize">{p.status || "-"}</span></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="lg:col-span-1">
                    <VendorBreakdown vendors={detail.vendors} churn={detail.churn} selectedClass={vendorClass} onSelectClass={setVendorClass} />
                  </div>
                  <div className="lg:col-span-2 min-w-0">
                    <LeaseTable load={loadLeases} vendorClass={vendorClass} onVendorClassChange={setVendorClass} showPrefix exportName={detail.site_name.replace(/[^\w.-]+/g, "_")} />
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  )
}
