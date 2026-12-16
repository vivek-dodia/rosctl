"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeft, ChevronRight, DoorOpen, Loader2, RefreshCw, Search, UserCheck, Users, X } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Tile } from "@/components/kea/shared"
import { UnitsTable } from "@/components/customers/units-table"
import { api, type UnitList, type UnitSiteSummary } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 100
type ContactFilter = "all" | "with" | "without"

/**
 * Every unit of every site, and who is known at each. Units come from NetBox (one tenant per
 * unit); the people are added here. Search finds a unit by number, site, name or phone number.
 */
function CustomersContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { canManageDevices } = useAuth()
  const [search, setSearch] = useState(params.get("q") ?? "")
  const [debounced, setDebounced] = useState(search)
  const [siteId, setSiteId] = useState<string>(params.get("site") ?? "all")
  const [building, setBuilding] = useState<string>(params.get("building") ?? "all")
  const [contact, setContact] = useState<ContactFilter>((params.get("contact") as ContactFilter) || "all")
  const [page, setPage] = useState(0)
  const [data, setData] = useState<UnitList | null>(null)
  const [sites, setSites] = useState<UnitSiteSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    const handle = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 250)
    return () => clearTimeout(handle)
  }, [search])

  // Keep the filters in the address bar so a view can be shared or reloaded
  useEffect(() => {
    const q = new URLSearchParams()
    if (debounced) q.set("q", debounced)
    if (siteId !== "all") q.set("site", siteId)
    if (siteId !== "all" && building !== "all") q.set("building", building)
    if (contact !== "all") q.set("contact", contact)
    const qs = q.toString()
    router.replace(qs ? `/customers?${qs}` : "/customers", { scroll: false })
  }, [debounced, siteId, building, contact, router])

  const load = useCallback(async () => {
    try {
      setError(null)
      const [units, siteList] = await Promise.all([
        api.getUnits({
          search: debounced || undefined,
          site_id: siteId !== "all" ? Number(siteId) : undefined,
          building: siteId !== "all" && building !== "all" ? building : undefined,
          contact: contact !== "all" ? contact : undefined,
          skip: page * PAGE_SIZE,
          limit: PAGE_SIZE,
        }),
        api.getUnitSites(),
      ])
      setData(units)
      setSites(siteList)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load units")
    }
  }, [debounced, siteId, building, contact, page])
  useEffect(() => { load() }, [load])

  const handleSync = async () => {
    setSyncing(true)
    setNotice(null)
    try {
      const r = await api.syncUnits()
      setNotice(`NetBox has ${r.units.toLocaleString()} units: ${r.created} new, ${r.updated} updated, ${r.removed} removed.`)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Sync failed")
    } finally {
      setSyncing(false)
    }
  }

  const allUnits = sites.reduce((n, s) => n + s.units, 0)
  const allWithContact = sites.reduce((n, s) => n + s.with_contact, 0)
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const filtered = Boolean(debounced) || siteId !== "all" || contact !== "all"
  // A building filter only means something within one site, and only when it has more than one
  // (a group with no building code is left out: a Select item cannot have an empty value)
  const buildings = (sites.find((s) => String(s.site_id) === siteId)?.buildings ?? []).filter((b) => b.code)

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Customers</h1>
                <p className="text-sm font-medium text-muted-foreground">Units per site, and who is known at each</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Unit, site, name, phone number..."
                    aria-label="Search units and contacts"
                    className="h-8 w-72 pl-9 pr-8 bg-secondary rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {canManageDevices && (
                  <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing} title="Copy the units from NetBox now">
                    <RefreshCw className={cn("h-4 w-4 mr-2", syncing && "animate-spin")} />Sync from NetBox
                  </Button>
                )}
              </div>
            </div>

            {notice && (
              <div className="bg-secondary rounded-lg px-4 py-2 text-sm flex items-center justify-between gap-3">
                <span>{notice}</span>
                <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-3">
              <Tile icon={DoorOpen} label="Units" value={allUnits.toLocaleString()} sub={`${sites.length} site${sites.length === 1 ? "" : "s"} with units`} />
              <Tile icon={UserCheck} label="Units with a contact" value={allWithContact.toLocaleString()} sub={allUnits ? `${((allWithContact / allUnits) * 100).toFixed(1)}% of units` : "no units yet"} />
              <Tile icon={Users} label="Units without a contact" value={(allUnits - allWithContact).toLocaleString()} sub="nobody linked yet" />
            </div>

            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                <h3 className="text-sm font-medium">
                  {filtered ? "Matching units" : "All units"}
                  {data && <span className="text-muted-foreground font-normal"> ({data.total.toLocaleString()})</span>}
                </h3>
                <div className="flex items-center gap-2">
                  <Select value={siteId} onValueChange={(v) => { setSiteId(v); setBuilding("all"); setPage(0) }}>
                    <SelectTrigger className="h-8 w-44 text-sm" aria-label="Site"><SelectValue placeholder="All sites" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All sites</SelectItem>
                      {sites.map((s) => (
                        <SelectItem key={s.site_id} value={String(s.site_id)}>{s.site_name} ({s.units})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {buildings.length > 1 && (
                    <Select value={building} onValueChange={(v) => { setBuilding(v); setPage(0) }}>
                      <SelectTrigger className="h-8 w-52 text-sm" aria-label="Building"><SelectValue placeholder="All buildings" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All buildings</SelectItem>
                        {buildings.map((b) => (
                          <SelectItem key={b.code} value={b.code}>{b.code}{b.name ? ` · ${b.name.split(",")[0]}` : ""} ({b.units})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <Select value={contact} onValueChange={(v) => { setContact(v as ContactFilter); setPage(0) }}>
                    <SelectTrigger className="h-8 w-44 text-sm" aria-label="Contact"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any contact state</SelectItem>
                      <SelectItem value="with">With a contact</SelectItem>
                      <SelectItem value="without">Without a contact</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {error ? (
                <div className="p-6 text-center text-sm text-destructive">{error}</div>
              ) : !data ? (
                <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
              ) : data.units.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {filtered ? "No units match the current search and filters." : "No units yet. Units are created in NetBox as tenants and copied here with the NetBox sync."}
                </div>
              ) : (
                <>
                  <UnitsTable units={data.units} />
                  {pages > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border text-sm text-muted-foreground">
                      <span>{(page * PAGE_SIZE + 1).toLocaleString()}–{Math.min((page + 1) * PAGE_SIZE, data.total).toLocaleString()} of {data.total.toLocaleString()}</span>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                        <span className="px-2 tabular-nums">{page + 1} / {pages}</span>
                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

export default function CustomersPage() {
  return (
    <Suspense fallback={null}>
      <CustomersContent />
    </Suspense>
  )
}
