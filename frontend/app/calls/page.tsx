"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { ChevronLeft, ChevronRight, HelpCircle, Loader2, Phone, PhoneIncoming, PhoneMissed, RefreshCw, Search, X } from "lucide-react"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Tile } from "@/components/kea/shared"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CallsTable } from "@/components/calls/calls-table"
import { CallersTable } from "@/components/calls/callers-table"
import { AssignCallDialog, type AssignTarget } from "@/components/calls/assign-dialog"
import { MissingUnitsTable } from "@/components/calls/missing-units"
import { CallbacksTable } from "@/components/calls/callbacks-table"
import { PropertyCallsTable } from "@/components/calls/property-calls-table"
import { NewTicketDialog, type TicketStart } from "@/components/tickets/ticket-dialog"
import { api, type Call, type Caller, type CallerList, type CallList, type CallState, type CallStats, type CallbackList, type MissingProperty, type PropertyCallList } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50
const CALLBACK_DAYS = 7   // how far back the Call back tab looks for callers nobody has reached
type Tab = CallState | "missing" | "callbacks" | "properties"
// "All calls" comes first and is where the page opens; the other tabs are the work queues
const DEFAULT_TAB: Tab = "all"
const STATES: { value: Tab; label: string }[] = [
  { value: "all", label: "All calls" },
  { value: "callbacks", label: "Call back" },
  { value: "needs_unit", label: "Needs a unit" },
  { value: "suggested", label: "Suggested" },
  { value: "matched", label: "Matched" },
  { value: "ignored", label: "Set aside" },
  { value: "properties", label: "By property" },
  { value: "missing", label: "Missing units" },
]
type Direction = "any" | "incoming" | "outgoing"
type View = "callers" | "calls"
const PERIODS = [{ value: "0", label: "Any time" }, { value: "1", label: "Last 24 hours" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }]

/**
 * The support lines' call log, copied from JustCall. A call from a number already recorded at a
 * unit is matched on its own; the rest wait under "Needs a unit" for someone to say who called.
 */
function CallsContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { canManageDevices, canWrite } = useAuth()
  const canEdit = canWrite("customers:write")
  const canTicket = canWrite("tickets:write")
  const [ticketing, setTicketing] = useState<TicketStart | null>(null)
  const [state, setState] = useState<Tab>((params.get("state") as Tab) || DEFAULT_TAB)
  const [missing, setMissing] = useState<MissingProperty[] | null>(null)
  const [callbacks, setCallbacks] = useState<CallbackList | null>(null)
  const [properties, setProperties] = useState<PropertyCallList | null>(null)
  const [callbackCount, setCallbackCount] = useState<number | null>(null)
  const [stats, setStats] = useState<CallStats | null>(null)
  const [direction, setDirection] = useState<Direction>((params.get("direction") as Direction) || "any")
  const [search, setSearch] = useState(params.get("q") ?? "")
  // One property's calls, from the By property tab; the name is only for the chip
  const [site, setSite] = useState<{ id: number; name: string } | null>(
    params.get("site") ? { id: Number(params.get("site")), name: params.get("site_name") ?? "one property" } : null,
  )
  const [debounced, setDebounced] = useState(search)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<CallList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  // The clear-cut suggestions that one click would confirm: counted when asked, applied on a yes
  const [bulk, setBulk] = useState<{ numbers: number; calls: number; left: number } | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [assigning, setAssigning] = useState<AssignTarget | null>(null)
  const [view, setView] = useState<View>((params.get("view") as View) || "callers")
  const [days, setDays] = useState(params.get("days") ?? "0")
  const [callers, setCallers] = useState<CallerList | null>(null)
  const [callerSort, setCallerSort] = useState<"calls" | "recent">(params.get("sort") === "recent" ? "recent" : "calls")
  // Waiting calls can be worked one number at a time; the other tabs are always a list of calls
  const waitingTab = state === "needs_unit" || state === "suggested"
  const byCaller = waitingTab && view === "callers"

  useEffect(() => {
    const handle = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 250)
    return () => clearTimeout(handle)
  }, [search])

  useEffect(() => {
    const q = new URLSearchParams()
    if (state !== DEFAULT_TAB) q.set("state", state)
    if (direction !== "any") q.set("direction", direction)
    if (debounced) q.set("q", debounced)
    if (site && state === "all") { q.set("site", String(site.id)); q.set("site_name", site.name) }
    if (view !== "callers") q.set("view", view)
    if (days !== "0") q.set("days", days)
    if (callerSort !== "calls") q.set("sort", callerSort)
    const qs = q.toString()
    router.replace(qs ? `/calls?${qs}` : "/calls", { scroll: false })
  }, [state, direction, debounced, view, days, callerSort, site, router])

  const load = useCallback(async () => {
    try {
      setError(null)
      api.getCallStats({ days: 7 }).then(setStats).catch(() => setStats(null))
      if (state === "callbacks") {
        const [waiting, counts] = await Promise.all([
          api.getCallbacks({ days: CALLBACK_DAYS, search: debounced || undefined, skip: page * PAGE_SIZE, limit: PAGE_SIZE }), api.getCalls({ state: "all", limit: 1 }),
        ])
        setCallbacks(waiting)
        if (!debounced) setCallbackCount(waiting.total)
        setData(counts)
        return
      }
      api.getCallbacks({ days: CALLBACK_DAYS, limit: 1 }).then((c) => setCallbackCount(c.total)).catch(() => setCallbackCount(null))
      if (state === "properties") {
        const [byProperty, counts] = await Promise.all([api.getCallsByProperty(days !== "0" ? Number(days) : undefined), api.getCalls({ state: "all", limit: 1 })])
        setProperties(byProperty)
        setData(counts)
        return
      }
      if (state === "missing") {
        const [properties, counts] = await Promise.all([api.getMissingUnits(), api.getCalls({ state: "all", limit: 1 })])
        setMissing(properties)
        setData(counts)
        return
      }
      if (byCaller) {
        // The call list is still read (one row) for the tab counts and the sync time
        const [numbers, counts] = await Promise.all([
          api.getCallers({ search: debounced || undefined, sort: callerSort, suggested: state === "suggested", skip: page * PAGE_SIZE, limit: PAGE_SIZE }),
          api.getCalls({ state, limit: 1 }),
        ])
        setCallers(numbers)
        setData(counts)
        return
      }
      setData(await api.getCalls({
        state, direction: direction === "any" ? undefined : direction, search: debounced || undefined,
        site_id: state === "all" && site ? site.id : undefined,
        days: days !== "0" ? Number(days) : undefined, skip: page * PAGE_SIZE, limit: PAGE_SIZE,
      }))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load calls")
    }
  }, [state, direction, debounced, page, byCaller, days, callerSort, site])
  useEffect(() => { load() }, [load])

  const handleSync = async () => {
    setSyncing(true)
    setNotice(null)
    try {
      const r = await api.syncCalls()
      setNotice(`Read ${r.calls.toLocaleString()} recent calls from JustCall: ${r.created} new, ${r.updated} updated, ${r.matched} matched to a unit.`)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Sync failed")
    } finally {
      setSyncing(false)
    }
  }

  const handleConfirm = async (call: Call) => {
    try {
      await api.assignCall(call.id, { unit_id: call.candidates[0].id, contact_name: call.contact_name, remember_number: true })
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not assign the call")
    }
  }

  const handleIgnore = async (call: Call, ignored: boolean) => {
    try {
      await api.ignoreCall(call.id, ignored)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not update the call")
    }
  }

  const confirmCaller = async (caller: Caller) => {
    try {
      await api.assignCall(caller.last_call_id, {
        unit_id: caller.candidates[0].id, contact_name: caller.contact_name, remember_number: true, whole_number: true,
      })
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not assign the caller")
    }
  }

  const ignoreCaller = async (caller: Caller) => {
    try {
      await api.ignoreCall(caller.last_call_id, true)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not set the number aside")
    }
  }

  const countSuggestions = async () => {
    setNotice(null)
    try {
      setBulk(await api.confirmSuggestions(true))
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not count the suggestions")
    }
  }

  const confirmSuggestions = async () => {
    setConfirming(true)
    try {
      const r = await api.confirmSuggestions()
      setBulk(null)
      setNotice(`Confirmed ${r.numbers.toLocaleString()} ${r.numbers === 1 ? "number" : "numbers"}: ${r.calls.toLocaleString()} calls now have their unit.${r.left ? ` ${r.left} left for you to decide.` : ""}`)
      await load()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not confirm the suggestions")
    } finally {
      setConfirming(false)
    }
  }

  // A number's calls: the full list, searched for it
  // A property from the Missing units tab: the waiting callers whose notes name it
  const showProperty = (property: string) => {
    setState("needs_unit")
    setView("callers")
    setSearch(property)
    setPage(0)
  }

  const showNumber = (number: string) => {
    setState("all")
    setSearch(number)
    setPage(0)
  }

  const onMissing = state === "missing"
  const onCallbacks = state === "callbacks"
  const onProperties = state === "properties"
  const rowTotal = onMissing || onProperties ? 0 : onCallbacks ? callbacks?.total ?? 0 : byCaller ? callers?.total ?? 0 : data?.total ?? 0
  const pages = Math.max(1, Math.ceil(rowTotal / PAGE_SIZE))
  const filtered = Boolean(debounced) || (state === "all" && site !== null) || (!byCaller && (direction !== "any" || days !== "0"))
  const ready = onProperties ? properties !== null && data !== null : onMissing ? missing !== null && data !== null : onCallbacks ? callbacks !== null && data !== null : byCaller ? callers !== null && data !== null : data !== null
  const empty = onProperties ? properties?.properties.length === 0 : onMissing ? missing?.length === 0 : onCallbacks ? callbacks?.callbacks.length === 0 : byCaller ? callers?.callers.length === 0 : data?.calls.length === 0

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Calls</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  The support lines&apos; call log, and the unit each call was with
                  {data?.last_sync && ` · read from JustCall ${formatDistanceToNow(new Date(data.last_sync), { addSuffix: true })}`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Number, name, agent, unit, notes, transcript..."
                    aria-label="Search calls"
                    className="h-8 w-72 pl-9 pr-8 bg-secondary rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {canManageDevices && (
                  <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing} title="Read JustCall now">
                    <RefreshCw className={cn("h-4 w-4 mr-2", syncing && "animate-spin")} />Sync now
                  </Button>
                )}
              </div>
            </div>

            {(notice || data?.sync_error) && (
              <div className="bg-secondary rounded-lg px-4 py-2 text-sm flex items-center justify-between gap-3">
                <span>{notice ?? `The last JustCall sync failed: ${data?.sync_error}`}</span>
                {notice && <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>}
              </div>
            )}

            {stats && (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <Tile icon={Phone} label="Calls, last 7 days" value={stats.calls.toLocaleString()} sub={`${stats.incoming.toLocaleString()} incoming · ${(stats.calls - stats.incoming).toLocaleString()} outgoing`} />
                <Tile icon={PhoneIncoming} label="Incoming answered" value={stats.incoming ? `${Math.round((stats.answered / stats.incoming) * 100)}%` : "–"} sub={`${stats.answered.toLocaleString()} of ${stats.incoming.toLocaleString()} incoming calls`} />
                <Tile icon={PhoneMissed} label="Not answered" value={stats.missed.toLocaleString()} sub={`${stats.voicemails.toLocaleString()} left a voicemail`} />
                <Tile icon={HelpCircle} label="Numbers needing a unit" value={stats.waiting_numbers.toLocaleString()} sub={`${stats.waiting_calls.toLocaleString()} calls, all time`} />
              </div>
            )}

            <div className="bg-card rounded-lg border border-border overflow-hidden">
              <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1" role="tablist" aria-label="Which calls">
                  {STATES.map((s) => (
                    <button
                      key={s.value}
                      role="tab"
                      aria-selected={state === s.value}
                      onClick={() => { setState(s.value); setPage(0) }}
                      className={cn("h-8 px-3 rounded-lg text-sm transition-colors", state === s.value ? "bg-secondary text-foreground font-medium" : "text-muted-foreground hover:text-foreground")}
                    >
                      {s.label}
                      {s.value === "callbacks" && callbackCount !== null && callbackCount > 0 && (
                        <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">{callbackCount.toLocaleString()}</span>
                      )}
                      {s.value === "needs_unit" && data && data.needs_unit > 0 && (
                        <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">{data.needs_unit.toLocaleString()}</span>
                      )}
                      {s.value === "suggested" && data && data.suggested > 0 && (
                        <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">{data.suggested.toLocaleString()}</span>
                      )}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  {ready && (
                    <span className="text-sm text-muted-foreground tabular-nums">
                      {onProperties
                        ? `${(properties?.properties.length ?? 0).toLocaleString()} ${properties?.properties.length === 1 ? "property" : "properties"} · ${(properties?.calls ?? 0).toLocaleString()} calls`
                        : onCallbacks
                        ? `${(callbacks?.total ?? 0).toLocaleString()} ${callbacks?.total === 1 ? "caller" : "callers"} in the last ${CALLBACK_DAYS} days`
                        : onMissing
                        ? `${missing?.length ?? 0} ${missing?.length === 1 ? "property" : "properties"} · ${(missing ?? []).reduce((n, m) => n + m.calls, 0).toLocaleString()} calls`
                        : byCaller
                        ? `${(callers?.total ?? 0).toLocaleString()} ${callers?.total === 1 ? "number" : "numbers"} · ${(callers?.calls ?? 0).toLocaleString()} calls`
                        : `${(data?.total ?? 0).toLocaleString()} ${data?.total === 1 ? "call" : "calls"}`}
                    </span>
                  )}
                  {state === "suggested" && canEdit && (data?.suggested ?? 0) > 0 && (
                    <Button size="sm" variant="outline" className="h-8" onClick={countSuggestions}>Confirm all clear ones…</Button>
                  )}
                  {waitingTab && (
                    <Select value={view} onValueChange={(v) => { setView(v as View); setPage(0) }}>
                      <SelectTrigger className="h-8 w-36 text-sm" aria-label="Grouping"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="callers">By caller</SelectItem>
                        <SelectItem value="calls">By call</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  {byCaller && (
                    <Select value={callerSort} onValueChange={(v) => { setCallerSort(v as "calls" | "recent"); setPage(0) }}>
                      <SelectTrigger className="h-8 w-44 text-sm" aria-label="Order"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="calls">Most calls first</SelectItem>
                        <SelectItem value="recent">Most recent first</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                  {state === "all" && site && (
                    <span className="inline-flex items-center gap-1.5 h-8 pl-3 pr-2 rounded-lg bg-secondary text-sm">
                      {site.name}
                      <button onClick={() => { setSite(null); setPage(0) }} aria-label="Show every property" className="text-muted-foreground hover:text-foreground"><X className="h-3.5 w-3.5" /></button>
                    </span>
                  )}
                  {onProperties && (
                    <Select value={days} onValueChange={(v) => setDays(v)}>
                      <SelectTrigger className="h-8 w-40 text-sm" aria-label="Period"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  {!byCaller && !onMissing && !onCallbacks && !onProperties && (
                    <>
                      <Select value={days} onValueChange={(v) => { setDays(v); setPage(0) }}>
                        <SelectTrigger className="h-8 w-40 text-sm" aria-label="Period"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {PERIODS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Select value={direction} onValueChange={(v) => { setDirection(v as Direction); setPage(0) }}>
                        <SelectTrigger className="h-8 w-40 text-sm" aria-label="Direction"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="any">Both directions</SelectItem>
                          <SelectItem value="incoming">Incoming</SelectItem>
                          <SelectItem value="outgoing">Outgoing</SelectItem>
                        </SelectContent>
                      </Select>
                    </>
                  )}
                </div>
              </div>

              {error ? (
                <div className="p-6 text-center text-sm text-destructive">{error}</div>
              ) : !ready || !data ? (
                <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
              ) : empty ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {onProperties ? "No call in this period can be tied to a property yet."
                    : onCallbacks && debounced ? "No caller waiting for a call back matches the search."
                    : onCallbacks ? `Nobody is waiting for a call back: every caller from the last ${CALLBACK_DAYS} days who did not get through has been spoken to since.`
                    : onMissing ? "No waiting call names an account that rosctl has no unit for."
                    : filtered ? "No calls match the current search and filters."
                    : state === "needs_unit" ? "Every call has a unit or was set aside."
                    : state === "suggested" ? "No suggestions waiting. A unit is suggested when an agent's note names its account."
                    : state === "all" ? "No calls yet. Calls are copied from JustCall once it is enabled in Settings."
                    : "No calls here yet."}
                </div>
              ) : (
                <>
                  {onProperties ? (
                    <>
                      <p className="px-4 py-3 text-sm text-muted-foreground border-b border-border">
                        A call counts for the property of its unit, of the unit its notes suggest, or of the account its notes name.
                        {properties && properties.unattributed > 0 && ` ${properties.unattributed.toLocaleString()} of the ${properties.calls.toLocaleString()} calls in this period cannot be tied to a property yet.`}
                      </p>
                      <PropertyCallsTable properties={properties?.properties ?? []} onProperty={(p) => {
                        if (p.site_id !== null) { setSite({ id: p.site_id, name: p.name }); setSearch("") } else { setSite(null); setSearch(p.search) }
                        setState("all")
                        setPage(0)
                      }} />
                    </>
                  ) : onCallbacks ? (
                    <>
                      <p className="px-4 py-3 text-sm text-muted-foreground border-b border-border">
                        These callers rang without getting through and nobody has spoken to them since. A caller leaves the list once a call with their number connects.
                      </p>
                      <CallbacksTable
                        callbacks={callbacks?.callbacks ?? []}
                        onNumber={showNumber}
                        onDone={canEdit ? async (c) => {
                          try { await api.markCallbackDone(c.contact_number); await load() } catch (e) { setNotice(e instanceof Error ? e.message : "Could not mark the caller done") }
                        } : undefined}
                        onIgnore={canEdit ? async (c) => {
                          try { await api.ignoreCall(c.last_call_id, true); await load() } catch (e) { setNotice(e instanceof Error ? e.message : "Could not set the number aside") }
                        } : undefined}
                      />
                    </>
                  ) : onMissing ? (
                    <>
                      <p className="px-4 py-3 text-sm text-muted-foreground border-b border-border">
                        Agents name these accounts in their notes, but rosctl has no units for them. Add a property&apos;s units in NetBox and its waiting calls become one-click suggestions.
                      </p>
                      <MissingUnitsTable properties={missing ?? []} onProperty={showProperty} />
                    </>
                  ) : byCaller ? (
                    <CallersTable
                      callers={callers?.callers ?? []}
                      onNumber={showNumber}
                      onAssign={canEdit ? (c) => setAssigning({ id: c.last_call_id, contact_number: c.contact_number, contact_number_display: c.contact_number_display, contact_name: c.contact_name, candidates: c.candidates, waiting: c.calls }) : undefined}
                      onConfirm={canEdit ? confirmCaller : undefined}
                      onIgnore={canEdit ? ignoreCaller : undefined}
                    />
                  ) : (
                    <CallsTable calls={data.calls} onNumber={showNumber} onAssign={canEdit ? setAssigning : undefined} onConfirm={canEdit ? handleConfirm : undefined} onIgnore={canEdit ? handleIgnore : undefined} onTicket={canTicket ? (call) => setTicketing({ call }) : undefined} />
                  )}
                  {pages > 1 && (
                    <div className="flex items-center justify-between px-4 py-3 border-t border-border text-sm text-muted-foreground">
                      <span>{(page * PAGE_SIZE + 1).toLocaleString()}–{Math.min((page + 1) * PAGE_SIZE, rowTotal).toLocaleString()} of {rowTotal.toLocaleString()}</span>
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

      <AssignCallDialog call={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); load() }} />
      <AlertDialog open={bulk !== null} onOpenChange={(open) => { if (!open && !confirming) setBulk(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm the clear suggestions?</AlertDialogTitle>
            <AlertDialogDescription>
              {bulk && bulk.numbers > 0
                ? `${bulk.numbers.toLocaleString()} ${bulk.numbers === 1 ? "number has" : "numbers have"} notes that name one unit and nothing else. Each number is saved on its unit and its ${bulk.calls.toLocaleString()} waiting calls go to that unit, as if you had clicked Confirm on each.`
                : "No number is clear-cut: each one's notes name more than one unit, or an account with no unit."}
              {bulk && bulk.left > 0 && ` ${bulk.left} ${bulk.left === 1 ? "number is" : "numbers are"} left for you to decide: the notes name two units, an account with no unit, or the number is already on another unit.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirming}>Cancel</AlertDialogCancel>
            {bulk && bulk.numbers > 0 && (
              <AlertDialogAction disabled={confirming} onClick={(e) => { e.preventDefault(); confirmSuggestions() }}>
                {confirming ? "Confirming…" : `Confirm ${bulk.numbers.toLocaleString()}`}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <NewTicketDialog
        start={ticketing}
        onClose={() => setTicketing(null)}
        onCreated={(t) => { setTicketing(null); setNotice(`Opened ticket ${t.identifier}: ${t.title}`); load() }}
        onLinked={(t) => { setTicketing(null); setNotice(`Added the call to ticket ${t.identifier}: ${t.title}`); load() }}
      />
    </div>
  )
}

export default function CallsPage() {
  return (
    <Suspense fallback={null}>
      <CallsContent />
    </Suspense>
  )
}
