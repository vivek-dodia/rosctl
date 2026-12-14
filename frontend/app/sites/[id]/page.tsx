"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { Activity, ArrowLeft, Building2, Loader2, MapPin, Network, RefreshCw, Router as RouterIcon, Server, Users } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tile, UtilizationBar } from "@/components/kea/shared"
import { api, type SiteDevice, type SiteOverview, type Unit } from "@/lib/api"
import { UnitsTable } from "@/components/customers/units-table"
import { formatBps } from "@/lib/router-view"
import { cn } from "@/lib/utils"

/** A device's state as one word, with the dot colour that goes with it. */
function deviceState(device: SiteDevice): { label: string; dot: string } {
  if (!device.in_service) return { label: "not in service", dot: "bg-muted-foreground/40" }
  if (device.status === "online") return { label: "online", dot: "bg-emerald-500" }
  if (device.status === "offline") return { label: "offline", dot: "bg-red-500" }
  return { label: "unknown", dot: "bg-muted-foreground/40" }
}

/**
 * One site at a glance: are its devices up, how busy is the router's uplink, and how full are its
 * DHCP pools. Everything links on to the page that has the detail.
 */
export default function SitePage() {
  const params = useParams<{ id: string }>()
  const id = Number(params.id)
  const [data, setData] = useState<SiteOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [units, setUnits] = useState<{ units: Unit[]; total: number; with_contact: number } | null>(null)
  const [siteCalls, setSiteCalls] = useState<number | null>(null)   // calls with this site's units, last 30 days

  const load = useCallback(async () => {
    try {
      setError(null)
      // Units are a second request so a problem there cannot hide the rest of the page
      api.getUnits({ site_id: id, limit: 500 }).then(setUnits).catch(() => setUnits(null))
      api.getCallStats({ site_id: id, days: 30 }).then((s) => setSiteCalls(s.calls)).catch(() => setSiteCalls(null))
      setData(await api.getSiteOverview(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load the site")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [id])
  useEffect(() => { load() }, [load])

  const site = data?.site
  const inService = data?.devices.filter((d) => d.in_service).length ?? 0
  const leafPrefixes = data?.prefixes.filter((p) => !p.is_container) ?? []

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3 min-w-0">
                <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0">
                  <Link href="/sites" aria-label="Back to sites"><ArrowLeft className="h-4 w-4" /></Link>
                </Button>
                <div className="min-w-0">
                  <h1 className="text-xl font-semibold tracking-tight text-foreground truncate">{site?.name ?? "Site"}</h1>
                  <p className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                    {site?.location ? <><MapPin className="h-3.5 w-3.5" />{site.location}</> : site?.description || "Site overview"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {site?.router_device_id && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/devices/${site.router_device_id}?view=simple`}><RouterIcon className="h-4 w-4 mr-2" />Router</Link>
                  </Button>
                )}
                {site && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/devices?site=${site.id}`}><Server className="h-4 w-4 mr-2" />Devices</Link>
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={() => { setRefreshing(true); load() }} disabled={refreshing}>
                  <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />Refresh
                </Button>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : error || !data || !site ? (
              <div className="bg-destructive/10 rounded-lg p-4 text-sm text-destructive">{error ?? "Site not found"}</div>
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                  <Tile
                    icon={Server}
                    label="Devices online"
                    value={`${site.online_count} of ${inService}`}
                    sub={site.offline_count > 0 ? `${site.offline_count} offline` : inService === 0 ? "no devices in service" : "all answering"}
                    title="Devices in service that answered their last health check"
                  />
                  <Tile
                    icon={Activity}
                    label="Router uplink now"
                    value={data.uplink ? `↓ ${formatBps(data.uplink.rx_bps)}` : "–"}
                    sub={data.uplink ? `↑ ${formatBps(data.uplink.tx_bps)} · ${data.uplink.interface}` : site.router_device_id ? "no recent sample" : "no router at this site"}
                    title="Latest uplink reading of the site's router"
                  />
                  <Tile
                    icon={Users}
                    label="Active DHCP leases"
                    value={data.active_leases.toLocaleString()}
                    sub={`${leafPrefixes.length} prefix${leafPrefixes.length === 1 ? "" : "es"}`}
                    title="Active Kea leases in this site's prefixes"
                  />
                  <Tile
                    icon={Building2}
                    label="Fullest pool"
                    value={leafPrefixes.length ? `${Math.max(...leafPrefixes.map((p) => p.utilization)).toFixed(1)}%` : "–"}
                    sub={leafPrefixes.length ? [...leafPrefixes].sort((a, b) => b.utilization - a.utilization)[0].prefix : "no DHCP prefixes"}
                  />
                </div>

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border"><h3 className="text-sm font-medium">Devices ({data.devices.length})</h3></div>
                  {data.devices.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">No devices are assigned to this site.</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Device</TableHead><TableHead>Role</TableHead><TableHead>Status</TableHead>
                          <TableHead>Address</TableHead><TableHead>Model</TableHead><TableHead>RouterOS</TableHead><TableHead>Last seen</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.devices.map((d) => {
                          const state = deviceState(d)
                          return (
                            <TableRow key={d.id}>
                              <TableCell><Link href={`/devices/${d.id}`} className="text-sm font-medium hover:underline">{d.name}</Link></TableCell>
                              <TableCell className="text-sm text-muted-foreground">{d.device_role || d.role || "—"}</TableCell>
                              <TableCell><span className="inline-flex items-center gap-1.5 text-xs"><span className={cn("h-1.5 w-1.5 rounded-full", state.dot)} />{state.label}</span></TableCell>
                              <TableCell><code className="text-xs">{d.host ?? "—"}</code></TableCell>
                              <TableCell className="text-xs text-muted-foreground">{d.board ?? "—"}</TableCell>
                              <TableCell className="text-xs text-muted-foreground">{d.version ?? "—"}</TableCell>
                              <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{d.last_seen ? formatDistanceToNow(new Date(d.last_seen), { addSuffix: true }) : "never"}</TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  )}
                </div>

                {units && units.total > 0 && (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                      <h3 className="text-sm font-medium">
                        Units ({units.total.toLocaleString()})
                        <span className="text-muted-foreground font-normal">
                          {" "}· {units.with_contact.toLocaleString()} with a contact
                          {siteCalls !== null && siteCalls > 0 && ` · ${siteCalls.toLocaleString()} ${siteCalls === 1 ? "call" : "calls"} in 30 days`}
                        </span>
                      </h3>
                      <Link href={`/customers?site=${site.id}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">Open in Customers</Link>
                    </div>
                    <div className="max-h-[420px] overflow-y-auto">
                      <UnitsTable units={units.units} showSite={false} />
                    </div>
                  </div>
                )}

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center gap-2"><Network className="h-4 w-4 text-muted-foreground" /><h3 className="text-sm font-medium">DHCP prefixes ({data.prefixes.length})</h3></div>
                  {data.prefixes.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">No Kea DHCP prefixes are linked to this site.</div>
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Prefix</TableHead><TableHead>VLAN</TableHead><TableHead className="text-right">Active leases</TableHead>
                          <TableHead className="text-right">Pool</TableHead><TableHead>Used</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {data.prefixes.map((p) => (
                          <TableRow key={p.id} className={cn(p.is_container && "opacity-60")}>
                            <TableCell><Link href={`/kea-leases/${p.id}`} className="hover:underline"><code className="text-xs">{p.prefix}</code></Link>{p.is_container && <span className="ml-2 text-[11px] text-muted-foreground">parent</span>}</TableCell>
                            <TableCell className="text-xs text-muted-foreground">{p.vlan ?? "—"}</TableCell>
                            <TableCell className="text-right tabular-nums text-sm">{p.active_leases.toLocaleString()}</TableCell>
                            <TableCell className="text-right tabular-nums text-sm text-muted-foreground">{p.capacity.toLocaleString()}</TableCell>
                            <TableCell><UtilizationBar pct={p.utilization} /></TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  )}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
