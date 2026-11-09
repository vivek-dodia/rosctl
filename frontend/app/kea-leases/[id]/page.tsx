"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ArrowLeft, Building2, Loader2, Network, RefreshCw, Router as RouterIcon, Users } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { api, type KeaHistoryRange, type KeaLeaseQuery, type KeaPrefixDetail, type KeaVendorClass } from "@/lib/api"
import { LeaseHistoryChart } from "@/components/kea/lease-history-chart"
import { LeaseTable } from "@/components/kea/lease-table"
import { VendorBreakdown } from "@/components/kea/vendor-breakdown"
import { Tile, UtilizationBar, facilityOf, utilizationTitle } from "@/components/kea/shared"
import { cn } from "@/lib/utils"

/**
 * One CGNAT prefix: utilization against the Kea pool, lease history, vendor split and the
 * lease list. Everything is the sync snapshot (nothing queries Kea live).
 */
export default function KeaPrefixPage() {
  const params = useParams<{ id: string }>()
  const prefixId = Number(params.id)
  const [detail, setDetail] = useState<KeaPrefixDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vendorClass, setVendorClass] = useState<KeaVendorClass | null>(null)

  const fetchDetail = useCallback(async (showLoading = true) => {
    if (!Number.isFinite(prefixId)) { setError("Invalid prefix"); setLoading(false); return }
    try {
      if (showLoading) setLoading(true)
      setError(null)
      setDetail(await api.getKeaPrefix(prefixId))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load prefix")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [prefixId])

  useEffect(() => { fetchDetail() }, [fetchDetail])

  const loadHistory = useCallback((range: KeaHistoryRange) => api.getKeaPrefixHistory(prefixId, range), [prefixId])
  const loadLeases = useCallback((q: KeaLeaseQuery) => api.getKeaPrefixLeases(prefixId, q), [prefixId])

  const p = detail?.prefix
  const facility = p ? facilityOf(p) : null

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            {/* Breadcrumb / header */}
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Link href="/kea-leases" className="hover:text-foreground flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5" />Kea DHCP</Link>
                  {p?.site_name && (
                    <>
                      <span>/</span>
                      <Link href={`/kea-leases/site/${encodeURIComponent(p.site_name)}`} className="hover:text-foreground">{p.site_name}</Link>
                    </>
                  )}
                </div>
                <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2 flex-wrap">
                  {p ? <code>{p.prefix}</code> : "Prefix"}
                  {facility && <span className="text-xs px-1.5 py-0.5 rounded bg-muted font-normal">Facility {facility}</span>}
                  {p?.is_container && <span className="text-xs px-1.5 py-0.5 rounded bg-secondary text-muted-foreground font-normal">parent prefix</span>}
                  {p?.status && <span className="text-xs px-1.5 py-0.5 rounded-full bg-muted font-normal capitalize">{p.status}</span>}
                </h1>
                {p && (
                  <p className="text-sm text-muted-foreground truncate">
                    {p.description || p.vlan || "CGNAT pool"}
                    {p.vlan && p.description && ` · ${p.vlan}`}
                    {p.kea_subnet_id != null ? ` · Kea subnet ${p.kea_subnet_id}` : " · no Kea subnet (not on DHCP)"}
                    {p.last_synced_at && ` · synced ${formatDistanceToNow(new Date(p.last_synced_at), { addSuffix: true })}`}
                  </p>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={() => { setRefreshing(true); fetchDetail(false) }} disabled={refreshing}>
                <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />
                Refresh
              </Button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
                <p className="text-red-500">{error}</p>
                <button onClick={() => fetchDetail()} className="mt-4 text-sm hover:underline">Try again</button>
              </div>
            ) : detail && p ? (
              <>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <div className="bg-card rounded-lg border border-border p-4 lg:col-span-2" title={utilizationTitle(p)}>
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm text-muted-foreground">Utilization</p>
                        <p className="text-2xl font-semibold">{p.utilization.toFixed(1)}%</p>
                      </div>
                      <div className="text-right text-xs text-muted-foreground">
                        <p><span className="text-foreground font-medium">{p.active_leases.toLocaleString()}</span> active leases</p>
                        <p>of <span className="text-foreground font-medium">{(p.pool_size ?? p.total_addresses).toLocaleString()}</span> {p.pool_size != null ? "pool addresses" : "usable hosts"}</p>
                        {p.pool_size != null && <p>{p.prefix_utilization.toFixed(1)}% of the {p.total_addresses}-host prefix</p>}
                      </div>
                    </div>
                    <div className="mt-3"><UtilizationBar pct={p.utilization} /></div>
                  </div>
                  <Tile
                    icon={Network}
                    label="Pool"
                    value={p.pool_size != null ? p.pool_size.toLocaleString() : "—"}
                    sub={p.pool_size != null ? `of ${p.total_addresses} usable in the prefix` : "no Kea subnet for this prefix"}
                    title="Addresses in the Kea subnet's configured pools"
                  />
                  <Tile
                    icon={RouterIcon}
                    label="MikroTik leases"
                    value={p.mikrotik_leases.toLocaleString()}
                    sub={p.assigned_addresses != null ? `Kea reports ${p.assigned_addresses} assigned${p.declined_addresses ? `, ${p.declined_addresses} declined` : ""}` : "by vendor OUI — likely CPEs"}
                  />
                </div>

                <LeaseHistoryChart load={loadHistory} />

                <div className="grid gap-4 lg:grid-cols-3">
                  <div className="lg:col-span-1">
                    <VendorBreakdown vendors={detail.vendors} churn={detail.churn} selectedClass={vendorClass} onSelectClass={setVendorClass} />
                  </div>
                  <div className="lg:col-span-2 min-w-0">
                    <LeaseTable load={loadLeases} vendorClass={vendorClass} onVendorClassChange={setVendorClass} exportName={p.prefix.replace("/", "_")} />
                  </div>
                </div>

                {p.site_name && (
                  <div className="text-xs text-muted-foreground flex items-center gap-3">
                    <Building2 className="h-3.5 w-3.5" />
                    <Link href={`/kea-leases/site/${encodeURIComponent(p.site_name)}`} className="hover:underline">All prefixes at {p.site_name}</Link>
                    {p.site_id && <Link href={`/devices?site=${p.site_id}`} className="hover:underline flex items-center gap-1"><Users className="h-3.5 w-3.5" />Devices at this site</Link>}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  )
}
