"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { AlertTriangle, ChevronLeft, ChevronRight, Download, Loader2, Search, X } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { api, type KeaLease, type KeaLeaseList, type KeaLeaseQuery, type KeaVendorClass } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { MISPLACED_HINT, MISPLACED_LABEL, VendorClassBadge } from "@/components/kea/shared"
import { onuDetail, onuLabel, parseOnuCircuit } from "@/components/kea/relay-ports"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50

function toCsv(rows: KeaLease[]): string {
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`
  const header = ["mac", "ip_address", "hostname", "vendor", "vendor_class", "circuit_id", "remote_id", "olt_name", "pon", "onu_id", "onu_mac", "onu_serial", "prefix", "site", "kea_subnet_id", "active", "first_seen", "last_seen", "expires_at", "device_id"]
  const lines = rows.map((l) => {
    const onu = parseOnuCircuit(l.circuit_id)
    return [
      l.mac, l.ip_address, l.hostname, l.vendor, l.vendor_class, l.circuit_id, l.remote_id,
      onu?.oltName, onu?.pon, onu?.onu, onu?.onuMac, onu?.serial, l.prefix, l.site_name, l.kea_subnet_id,
      l.active ? "yes" : "no", l.first_seen, l.last_seen, l.expires_at, l.device_id,
    ].map(esc).join(",")
  })
  return [header.join(","), ...lines].join("\n")
}

/** Option 82: the relay port (or, behind an OLT, the PON port and ONU) and the relay itself. */
function RelayCell({ lease: l }: { lease: KeaLease }) {
  if (!l.circuit_id && !l.remote_id) {
    return <span className="text-xs text-muted-foreground" title="No option 82 on this lease (relay not sending it, or store-extended-info off)">—</span>
  }
  const onu = parseOnuCircuit(l.circuit_id)
  return (
    <div className="min-w-0" title={`Option 82${onu ? `\ncircuit-id ${l.circuit_id}` : ""}${l.relay_info ? `\nsub-options ${l.relay_info}` : ""}`}>
      {onu ? (
        <>
          <code className="text-xs whitespace-nowrap">{onuLabel(onu)}</code>
          <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">{onuDetail(onu)}</div>
        </>
      ) : l.circuit_id && <code className="text-xs">{l.circuit_id}</code>}
      {(onu?.oltName || l.remote_id) && (
        <div className="text-[11px] text-muted-foreground truncate max-w-[200px]">via {[onu?.oltName, l.remote_id].filter(Boolean).join(" · ")}</div>
      )}
    </div>
  )
}

/** What the lease search understands; shown as the placeholder and as the box's tooltip. */
export const LEASE_SEARCH_PLACEHOLDER = "MAC, IP, hostname, switch, port, pon 3, vlan 50…"
export const LEASE_SEARCH_HINT = [
  "Every word has to match. Searches:",
  "• MAC in any notation, whole or part: aabb, AA:BB, aa-bb, aabb.ccdd",
  "• IP address or part of one, or a prefix: 100.64.36.0/24",
  "• hostname, vendor, site, prefix, VLAN name",
  "• relay (option 82): switch, router or OLT name, port name, ONU serial or MAC",
  "• pon 3, onu 10, vlan 1055 for exact numbers",
].join("\n")

/**
 * Paged lease table for a prefix, a site or every lease. `load` is the API call; the table owns
 * paging, search, the vendor-class filter and the inactive toggle, and refetches when they change.
 * Pass `query` to drive the search from outside (the table then shows no search box of its own).
 */
export function LeaseTable({ load, vendorClass, onVendorClassChange, showPrefix, exportName, query, title = "Leases" }: {
  load: (params: KeaLeaseQuery) => Promise<KeaLeaseList>
  vendorClass: KeaVendorClass | null
  onVendorClassChange: (c: KeaVendorClass | null) => void
  showPrefix?: boolean
  exportName: string
  query?: string
  title?: string
}) {
  const { canManageDevices } = useAuth()
  const [data, setData] = useState<KeaLeaseList | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  // Adopt-as-CPE is two clicks: the first arms the row, the second (within a few seconds) adopts
  const [armedLeaseId, setArmedLeaseId] = useState<number | null>(null)
  const [adoptingLeaseId, setAdoptingLeaseId] = useState<number | null>(null)
  const [adoptMessage, setAdoptMessage] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    if (armedLeaseId === null) return
    const handle = setTimeout(() => setArmedLeaseId(null), 5000)
    return () => clearTimeout(handle)
  }, [armedLeaseId])
  const [ownSearch, setSearch] = useState("")
  const search = query ?? ownSearch
  const [debounced, setDebounced] = useState("")
  const [includeInactive, setIncludeInactive] = useState(false)
  const [loadedAt, setLoadedAt] = useState(0) // wall clock at the last successful load, for "not seen recently"

  useEffect(() => {
    const handle = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 300)
    return () => clearTimeout(handle)
  }, [search])
  useEffect(() => { setPage(0) }, [vendorClass, includeInactive])

  const fetchPage = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setData(await load({
        skip: page * PAGE_SIZE,
        limit: PAGE_SIZE,
        search: debounced || undefined,
        vendor_class: vendorClass ?? undefined,
        include_inactive: includeInactive,
      }))
      setLoadedAt(Date.now())
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load leases")
    } finally {
      setLoading(false)
    }
  }, [load, page, debounced, vendorClass, includeInactive])

  useEffect(() => { fetchPage() }, [fetchPage])

  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const handleAdopt = async (lease: KeaLease) => {
    if (armedLeaseId !== lease.id) { setArmedLeaseId(lease.id); return }
    setArmedLeaseId(null)
    setAdoptingLeaseId(lease.id)
    setAdoptMessage(null)
    try {
      const r = await api.adoptKeaLease(lease.id)
      setAdoptMessage({ ok: true, text: `Adopted ${r.name || lease.hostname || lease.mac} as device ${r.device_id} (${r.host})` })
      await fetchPage()
    } catch (e) {
      setAdoptMessage({ ok: false, text: e instanceof Error ? e.message : "Adoption failed" })
    } finally {
      setAdoptingLeaseId(null)
    }
  }

  const handleExport = () => {
    if (!data) return
    const blob = new Blob([toCsv(data.leases)], { type: "text/csv;charset=utf-8" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${exportName}-leases-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="bg-card rounded-lg border border-border overflow-hidden">
      <div className="p-4 border-b border-border flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h3 className="text-sm font-medium">
            {title} {data && <span className="text-muted-foreground font-normal">({data.active.toLocaleString()} active{includeInactive && total !== data.active ? `, ${(total - data.active).toLocaleString()} gone` : ""})</span>}
          </h3>
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          {vendorClass && (
            <button type="button" onClick={() => onVendorClassChange(null)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
              <VendorClassBadge vendorClass={vendorClass} /> <X className="h-3 w-3" />
            </button>
          )}
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer">
            <input type="checkbox" className="h-3.5 w-3.5" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
            include leases that left (90 days)
          </label>
        </div>
        <div className="flex items-center gap-2">
          {query === undefined && (
            <div className="relative w-72" title={LEASE_SEARCH_HINT}>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={LEASE_SEARCH_PLACEHOLDER}
                className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
              />
              {search && (
                <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
          <Button variant="outline" size="sm" onClick={handleExport} disabled={!data || data.leases.length === 0} title="Download this page as CSV">
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {adoptMessage && (
        <div className={cn("px-4 py-2 text-sm flex items-center justify-between gap-3 border-b border-border", adoptMessage.ok ? "bg-secondary" : "bg-destructive/10 text-destructive")}>
          <span>{adoptMessage.text}</span>
          <button type="button" onClick={() => setAdoptMessage(null)} className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
        </div>
      )}

      {error ? (
        <div className="p-6 text-center text-sm text-destructive">{error}</div>
      ) : data && data.leases.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          {total === 0 && !debounced && !vendorClass ? (query === undefined ? "No leases recorded for this pool yet." : "No leases recorded yet.") : "No leases match the current filter."}
        </div>
      ) : data ? (
        <>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>MAC</TableHead>
                <TableHead>IP</TableHead>
                <TableHead>Hostname</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead title="DHCP option 82 (relay agent information): the switch port the client was seen on, and the relay's identity">Relay port</TableHead>
                <TableHead title="Access point this client was last seen on (WiFi collector)">Access point</TableHead>
                {showPrefix && <TableHead>Prefix</TableHead>}
                <TableHead>First seen</TableHead>
                <TableHead>Last seen</TableHead>
                <TableHead>rosctl</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.leases.map((l) => (
                <TableRow key={l.id} className={cn(!l.active && "opacity-60")}>
                  <TableCell><code className="text-xs">{l.mac}</code></TableCell>
                  <TableCell><code className="text-xs">{l.ip_address}</code></TableCell>
                  <TableCell className="max-w-[260px] text-sm">
                    <div className="truncate" title={l.hostname ?? undefined}>{l.hostname || <span className="text-muted-foreground">—</span>}</div>
                    {l.misplaced_reason && (
                      <span
                        className="inline-flex items-center gap-1 text-[11px] text-yellow-700 dark:text-yellow-400"
                        title={MISPLACED_HINT[l.misplaced_reason]}
                      >
                        <AlertTriangle className="h-3 w-3" />{MISPLACED_LABEL[l.misplaced_reason]}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2 min-w-0">
                      <VendorClassBadge vendorClass={l.vendor_class} />
                      {l.vendor && <span className="text-xs text-muted-foreground truncate max-w-[180px]" title={l.vendor}>{l.vendor}</span>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <RelayCell lease={l} />
                  </TableCell>
                  <TableCell>
                    {l.ap_device_id ? (
                      <div className="min-w-0" title={l.ap_seen_at ? `Seen on this AP ${formatDistanceToNow(new Date(l.ap_seen_at), { addSuffix: true })}${l.ap_ssid ? ` · ${l.ap_ssid}` : ""}` : undefined}>
                        <Link href={`/devices/${l.ap_device_id}`} className="text-xs hover:underline whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {l.ap_device_name || `device ${l.ap_device_id}`}
                        </Link>
                        <div className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                          {l.ap_interface}{l.ap_signal != null ? ` · ${l.ap_signal} dBm` : ""}
                          {l.ap_seen_at && l.active && loadedAt - new Date(l.ap_seen_at).getTime() > 30 * 60 * 1000 && " · not seen recently"}
                        </div>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground" title="Not seen on any managed access point (wired, or the AP is not in rosctl)">—</span>
                    )}
                  </TableCell>
                  {showPrefix && (
                    <TableCell>
                      {l.prefix_id ? (
                        <Link href={`/kea-leases/${l.prefix_id}`} className="text-xs hover:underline" onClick={(e) => e.stopPropagation()}>
                          <code>{l.prefix}</code>
                        </Link>
                      ) : <span className="text-xs text-muted-foreground">—</span>}
                    </TableCell>
                  )}
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap" title={l.first_seen}>
                    {formatDistanceToNow(new Date(l.first_seen), { addSuffix: true })}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground whitespace-nowrap" title={l.last_seen}>
                    {l.active ? <span className="text-emerald-600 dark:text-emerald-400">active</span> : formatDistanceToNow(new Date(l.last_seen), { addSuffix: true })}
                  </TableCell>
                  <TableCell>
                    {l.device_id ? (
                      <Link href={`/devices/${l.device_id}`} className="text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary hover:underline whitespace-nowrap">
                        {l.device_name || `device ${l.device_id}`}
                      </Link>
                    ) : l.pending_serial ? (
                      <Link href="/enrollment" className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground hover:underline whitespace-nowrap" title="Waiting on the enrollment page">
                        pending
                      </Link>
                    ) : canManageDevices && l.active ? (
                      <button
                        type="button"
                        onClick={() => handleAdopt(l)}
                        disabled={adoptingLeaseId !== null}
                        title={armedLeaseId === l.id ? "Click again to adopt this device as a CPE" : "Adopt the device behind this lease as a CPE (direct mode, kea_default_* credentials)"}
                        className={cn(
                          "text-xs px-1.5 py-0.5 rounded whitespace-nowrap transition-colors",
                          armedLeaseId === l.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
                          adoptingLeaseId === l.id && "opacity-60",
                        )}
                      >
                        {adoptingLeaseId === l.id ? "adopting…" : armedLeaseId === l.id ? "confirm adopt" : "adopt as CPE"}
                      </button>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {pages > 1 && (
            <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground">
              <span>{page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total.toLocaleString()}</span>
              <div className="flex items-center gap-1">
                <Button variant="ghost" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                <span className="tabular-nums">{page + 1} / {pages}</span>
                <Button variant="ghost" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      )}
    </div>
  )
}
