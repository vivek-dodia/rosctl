"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowLeft, Check, ChevronDown, ChevronRight, Loader2, Network, Pencil, RefreshCw, Search, Server, X } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { api, type KeaRelay, type KeaRelaysResponse } from "@/lib/api"
import { RelayPorts, parseOnuCircuit } from "@/components/kea/relay-ports"
import { Tile } from "@/components/kea/shared"
import { cn } from "@/lib/utils"
import { useAuth } from "@/contexts/auth-context"

/**
 * DHCP relays as seen in Kea option 82: which switch (remote-id) relayed each lease and on which
 * port (circuit-id). Relays whose MAC is a known device's interface link to that device.
 */
export default function KeaRelaysPage() {
  const [data, setData] = useState<KeaRelaysResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [open, setOpen] = useState<Set<string>>(new Set())
  const { canManageDevices } = useAuth()
  // Naming a relay: which one is being edited, and the text typed so far
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const saveLabel = async (remoteId: string) => {
    setSaving(true)
    try {
      await api.setKeaRelayLabel(remoteId, draft.trim())
      setEditing(null)
      await fetchData(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the name")
    } finally {
      setSaving(false)
    }
  }

  const fetchData = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)
      setError(null)
      setData(await api.getKeaRelays())
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load relays")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])
  useEffect(() => { fetchData() }, [fetchData])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    const rows = data?.relays ?? []
    if (!q) return rows
    return rows.filter((r) =>
      r.remote_id.toLowerCase().includes(q) ||
      r.label?.toLowerCase().includes(q) ||
      r.device_name?.toLowerCase().includes(q) ||
      r.sites.some((s) => s.toLowerCase().includes(q)) ||
      r.ports.some((p) => p.circuit_id?.toLowerCase().includes(q)),
    )
  }, [data, search])

  const toggle = (id: string) => setOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const matched = (data?.relays ?? []).filter((r) => r.device_id).length

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <Link href="/kea-leases" className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"><ArrowLeft className="h-3.5 w-3.5" />Kea DHCP</Link>
                <h1 className="text-xl font-semibold tracking-tight">DHCP relays &amp; switch ports</h1>
                <p className="text-sm text-muted-foreground">What is plugged into which port, from option 82 on active leases</p>
              </div>
              <Button variant="outline" size="sm" onClick={() => { setRefreshing(true); fetchData(false) }} disabled={refreshing}>
                <RefreshCw className={cn("h-4 w-4 mr-2", refreshing && "animate-spin")} />Refresh
              </Button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin" /></div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center"><p className="text-red-500">{error}</p><button onClick={() => fetchData()} className="mt-4 text-sm hover:underline">Try again</button></div>
            ) : data ? (
              <>
                <div className="grid gap-4 md:grid-cols-3">
                  <Tile icon={Network} label="Relays" value={String(data.relays.length)} sub={`${matched} matched to a rosctl device`} />
                  <Tile icon={Server} label="Leases with option 82" value={data.leases_with_option82.toLocaleString()} sub={`${data.leases_without_option82.toLocaleString()} without (relay not sending it)`} />
                  <Tile icon={Network} label="Ports in use" value={String(data.relays.reduce((n, r) => n + r.ports.length, 0))} sub="distinct circuit-ids" />
                </div>

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center justify-between gap-4 flex-wrap">
                    <h3 className="text-sm font-medium">Relays ({visible.length})</h3>
                    <div className="relative max-w-xs w-full">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Relay MAC, device, site, port…"
                        className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border" />
                      {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
                    </div>
                  </div>
                  {visible.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      {data.relays.length === 0 ? "No option 82 on any active lease yet. Enable store-extended-info in kea-dhcp4 and relay-agent information on the switches." : "No relays match."}
                    </div>
                  ) : (
                    <ul className="divide-y divide-border">
                      {visible.map((r: KeaRelay) => {
                        const isOpen = open.has(r.remote_id)
                        // An OLT can name itself in its circuit-ids; use that when no rosctl device matches
                        const oltName = r.device_id ? null : r.ports.map((p) => parseOnuCircuit(p.circuit_id)?.oltName).find(Boolean)
                        return (
                          <li key={r.remote_id}>
                            {editing === r.remote_id && (
                              <form
                                className="flex items-center gap-2 px-4 pt-3 pl-11"
                                onSubmit={(e) => { e.preventDefault(); saveLabel(r.remote_id) }}
                              >
                                <input
                                  autoFocus
                                  value={draft}
                                  onChange={(e) => setDraft(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === "Escape") setEditing(null) }}
                                  maxLength={100}
                                  placeholder="Name for this relay (empty removes it)"
                                  aria-label={`Name for relay ${r.remote_id}`}
                                  className="h-8 w-72 px-3 bg-secondary rounded-lg text-sm focus:outline-none focus:ring-1 focus:ring-ring"
                                />
                                <Button type="submit" size="sm" variant="outline" disabled={saving}>
                                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                                </Button>
                                <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}><X className="h-4 w-4" /></Button>
                              </form>
                            )}
                            <div className="flex items-center">
                            <button type="button" onClick={() => toggle(r.remote_id)} className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 text-left hover:bg-secondary/50">
                              {isOpen ? <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {r.device_id ? (
                                    <Link href={`/devices/${r.device_id}`} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">{r.device_name}</Link>
                                  ) : r.label ? (
                                    <span className="font-medium" title="Name given in rosctl">{r.label}</span>
                                  ) : oltName ? (
                                    <span className="font-medium" title="Name the OLT sends in its option 82 circuit-ids">{oltName}</span>
                                  ) : (
                                    <span className="font-medium text-muted-foreground" title="No rosctl device has this MAC on an interface — adopt the switch, or refresh its device info">Unknown relay</span>
                                  )}
                                  <code className="text-xs text-muted-foreground">{r.remote_id}</code>
                                  {r.device_role && <span className="text-[11px] px-1.5 py-0.5 rounded bg-muted capitalize">{r.device_role}</span>}
                                </div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {r.sites.length > 0 ? r.sites.join(", ") : "no site"}{r.last_seen && ` · last lease ${formatDistanceToNow(new Date(r.last_seen), { addSuffix: true })}`}
                                </div>
                              </div>
                              <div className="text-right shrink-0 text-sm tabular-nums">
                                <div className="font-medium">{r.leases} lease{r.leases === 1 ? "" : "s"}</div>
                                <div className="text-xs text-muted-foreground">{r.ports.length} port{r.ports.length === 1 ? "" : "s"}</div>
                              </div>
                            </button>
                            {canManageDevices && !r.device_id && (
                              <Button
                                variant="ghost" size="sm" className="h-8 w-8 p-0 mr-3 shrink-0"
                                title={r.label ? "Rename this relay" : "Name this relay"}
                                aria-label={r.label ? `Rename relay ${r.label}` : `Name relay ${r.remote_id}`}
                                onClick={() => { setDraft(r.label ?? oltName ?? ""); setEditing(r.remote_id) }}
                              >
                                <Pencil className="h-4 w-4" />
                              </Button>
                            )}
                            </div>
                            {isOpen && <div className="px-4 pb-4 pl-11"><RelayPorts ports={r.ports} /></div>}
                          </li>
                        )
                      })}
                    </ul>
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
