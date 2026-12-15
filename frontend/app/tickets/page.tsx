"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { ChevronLeft, ChevronRight, Inbox, Loader2, Plus, RefreshCw, Search, Ticket as TicketIcon, UserRound, X } from "lucide-react"
import { Tile } from "@/components/kea/shared"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { TicketsTable } from "@/components/tickets/tickets-table"
import { NewTicketDialog, type TicketStart } from "@/components/tickets/ticket-dialog"
import { api, type TicketList, type TicketQuery } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50
type Tab = "open" | "mine" | "unassigned" | "closed" | "all"
const TABS: { value: Tab; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
  { value: "closed", label: "Closed" },
  { value: "all", label: "All" },
]
const FILTERS: Record<Tab, TicketQuery> = {
  open: { state: "open" },
  mine: { state: "open", assignee: "me" },
  unassigned: { state: "open", assignee: "none" },
  closed: { state: "closed" },
  all: { state: "all" },
}

/** Support tickets. They are stored as tasks in Vikunja; the unit, caller and assignee are kept here. */
function TicketsContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { canManageDevices, canWrite } = useAuth()
  const canEdit = canWrite("tickets:write")
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "open")
  const [search, setSearch] = useState(params.get("q") ?? "")
  const [debounced, setDebounced] = useState(search)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<TicketList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [creating, setCreating] = useState<TicketStart | null>(null)

  useEffect(() => {
    const handle = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 250)
    return () => clearTimeout(handle)
  }, [search])

  // Keep the tab and search in the address so a view can be linked to
  useEffect(() => {
    const q = new URLSearchParams()
    if (tab !== "open") q.set("tab", tab)
    if (debounced) q.set("q", debounced)
    const qs = q.toString()
    router.replace(`/tickets${qs ? `?${qs}` : ""}`, { scroll: false })
  }, [tab, debounced, router])

  const load = useCallback(async () => {
    try {
      setError(null)
      setData(await api.getTickets({ ...FILTERS[tab], search: debounced || undefined, skip: page * PAGE_SIZE, limit: PAGE_SIZE }))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load tickets")
    }
  }, [tab, debounced, page])
  useEffect(() => { load() }, [load])

  const handleSync = async () => {
    setSyncing(true)
    setNotice(null)
    try {
      const r = await api.syncTickets()
      setNotice(`Read ${r.tasks.toLocaleString()} ${r.tasks === 1 ? "ticket" : "tickets"} from Vikunja: ${r.created} new, ${r.updated} changed.`)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Sync failed")
    } finally {
      setSyncing(false)
    }
  }

  const pages = data ? Math.ceil(data.total / PAGE_SIZE) : 0
  const count = (value: Tab) => (value === "open" ? data?.open : value === "mine" ? data?.mine : value === "unassigned" ? data?.unassigned : 0) ?? 0

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Tickets</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  Support work on units, from calls and by hand
                  {data?.last_sync && ` · read from Vikunja ${formatDistanceToNow(new Date(data.last_sync), { addSuffix: true })}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Title, ticket number, caller, unit..."
                    aria-label="Search tickets"
                    className="h-8 w-72 pl-9 pr-8 bg-secondary rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {canManageDevices && data?.enabled && (
                  <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing} title="Read Vikunja now">
                    <RefreshCw className={cn("h-4 w-4 mr-2", syncing && "animate-spin")} />Sync now
                  </Button>
                )}
                {canEdit && data?.enabled && (
                  <Button size="sm" onClick={() => setCreating({})}><Plus className="h-4 w-4 mr-1" />New ticket</Button>
                )}
              </div>
            </div>

            {(notice || data?.sync_error) && (
              <div className="bg-secondary rounded-lg px-4 py-2 text-sm flex items-center justify-between gap-3">
                <span>{notice ?? `The last Vikunja sync failed: ${data?.sync_error}`}</span>
                {notice && <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
              </div>
            )}

            {data && !data.enabled && (
              <div className="bg-secondary rounded-lg px-4 py-3 text-sm">
                Tickets are stored in Vikunja, which is not set up yet.{" "}
                {canManageDevices ? <Link href="/settings" className="underline">Add its address and API token in Settings</Link> : "Ask an administrator to add it in Settings."}
              </div>
            )}

            {data && (
              <div className="grid gap-4 md:grid-cols-3">
                <Tile icon={TicketIcon} label="Open tickets" value={data.open.toLocaleString()} />
                <Tile icon={UserRound} label="Assigned to you" value={data.mine.toLocaleString()} />
                <Tile icon={Inbox} label="Unassigned" value={data.unassigned.toLocaleString()} sub={data.unassigned ? "Open with nobody on them" : undefined} />
              </div>
            )}

            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1" role="tablist" aria-label="Which tickets">
                  {TABS.map((t) => (
                    <button
                      key={t.value}
                      role="tab"
                      aria-selected={tab === t.value}
                      onClick={() => { setTab(t.value); setPage(0) }}
                      className={cn("h-8 px-3 rounded-lg text-sm transition-colors", tab === t.value ? "bg-secondary text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
                    >
                      {t.label}
                      {count(t.value) > 0 && <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">{count(t.value).toLocaleString()}</span>}
                    </button>
                  ))}
                </div>
                {data && <span className="text-sm text-muted-foreground tabular-nums">{data.total.toLocaleString()} {data.total === 1 ? "ticket" : "tickets"}</span>}
              </div>

              {error ? (
                <div className="p-6 text-center text-sm text-destructive">{error}</div>
              ) : !data ? (
                <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
              ) : data.tickets.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {debounced ? "No tickets match the search."
                    : tab === "open" ? "No open tickets. Open one here, or from a call on the Calls page."
                    : tab === "mine" ? "Nothing open is assigned to you."
                    : tab === "unassigned" ? "Every open ticket has someone on it."
                    : "No tickets here yet."}
                </div>
              ) : (
                <>
                  <TicketsTable tickets={data.tickets} />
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

      <NewTicketDialog start={creating} onClose={() => setCreating(null)} onCreated={(t) => router.push(`/tickets/${t.id}`)} />
    </div>
  )
}

export default function TicketsPage() {
  return (
    <Suspense fallback={null}>
      <TicketsContent />
    </Suspense>
  )
}
