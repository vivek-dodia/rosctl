"use client"

import { Suspense, useCallback, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { ChevronLeft, ChevronRight, Loader2, RefreshCw, Search, X } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CallsTable } from "@/components/calls/calls-table"
import { AssignCallDialog } from "@/components/calls/assign-dialog"
import { api, type Call, type CallList, type CallState } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { cn } from "@/lib/utils"

const PAGE_SIZE = 50
const STATES: { value: CallState; label: string }[] = [
  { value: "needs_unit", label: "Needs a unit" },
  { value: "suggested", label: "Suggested" },
  { value: "matched", label: "Matched" },
  { value: "ignored", label: "Set aside" },
  { value: "all", label: "All calls" },
]
type Direction = "any" | "incoming" | "outgoing"

/**
 * The support lines' call log, copied from JustCall. A call from a number already recorded at a
 * unit is matched on its own; the rest wait under "Needs a unit" for someone to say who called.
 */
function CallsContent() {
  const router = useRouter()
  const params = useSearchParams()
  const { canManageDevices, canWrite } = useAuth()
  const canEdit = canWrite("customers:write")
  const [state, setState] = useState<CallState>((params.get("state") as CallState) || "needs_unit")
  const [direction, setDirection] = useState<Direction>((params.get("direction") as Direction) || "any")
  const [search, setSearch] = useState(params.get("q") ?? "")
  const [debounced, setDebounced] = useState(search)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<CallList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [assigning, setAssigning] = useState<Call | null>(null)

  useEffect(() => {
    const handle = setTimeout(() => { setDebounced(search.trim()); setPage(0) }, 250)
    return () => clearTimeout(handle)
  }, [search])

  useEffect(() => {
    const q = new URLSearchParams()
    if (state !== "needs_unit") q.set("state", state)
    if (direction !== "any") q.set("direction", direction)
    if (debounced) q.set("q", debounced)
    const qs = q.toString()
    router.replace(qs ? `/calls?${qs}` : "/calls", { scroll: false })
  }, [state, direction, debounced, router])

  const load = useCallback(async () => {
    try {
      setError(null)
      setData(await api.getCalls({
        state, direction: direction === "any" ? undefined : direction, search: debounced || undefined,
        skip: page * PAGE_SIZE, limit: PAGE_SIZE,
      }))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load calls")
    }
  }, [state, direction, debounced, page])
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

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1
  const filtered = Boolean(debounced) || direction !== "any"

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
                    placeholder="Number, name, agent, unit, notes..."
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
                  {data && <span className="text-sm text-muted-foreground tabular-nums">{data.total.toLocaleString()} {data.total === 1 ? "call" : "calls"}</span>}
                  <Select value={direction} onValueChange={(v) => { setDirection(v as Direction); setPage(0) }}>
                    <SelectTrigger className="h-8 w-40 text-sm" aria-label="Direction"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="any">Both directions</SelectItem>
                      <SelectItem value="incoming">Incoming</SelectItem>
                      <SelectItem value="outgoing">Outgoing</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {error ? (
                <div className="p-6 text-center text-sm text-destructive">{error}</div>
              ) : !data ? (
                <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
              ) : data.calls.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">
                  {filtered ? "No calls match the current search and filters."
                    : state === "needs_unit" ? "Every call has a unit or was set aside."
                    : state === "suggested" ? "No suggestions waiting. A unit is suggested when an agent's note names its account."
                    : state === "all" ? "No calls yet. Calls are copied from JustCall once it is enabled in Settings."
                    : "No calls here yet."}
                </div>
              ) : (
                <>
                  <CallsTable calls={data.calls} onAssign={canEdit ? setAssigning : undefined} onConfirm={canEdit ? handleConfirm : undefined} onIgnore={canEdit ? handleIgnore : undefined} />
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

      <AssignCallDialog call={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); load() }} />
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
