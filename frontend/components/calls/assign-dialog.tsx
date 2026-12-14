"use client"

import { useEffect, useState } from "react"
import { Check, Loader2, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api, type CallUnit } from "@/lib/api"
import { cn } from "@/lib/utils"

/**
 * Pick the unit a call was with. Saving also records the number on the unit (unless unticked),
 * so the other calls from that number, and the next ones, match by themselves.
 */
/** What is being assigned: one call, or (from the callers view) a number with all its waiting calls. */
export interface AssignTarget {
  id: number                       // the call to assign
  contact_number: string | null
  contact_number_display: string | null
  contact_name: string | null
  candidates: CallUnit[]
  waiting?: number                 // set for a whole number: how many calls follow
}

export function AssignCallDialog({ call, onClose, onSaved }: { call: AssignTarget | null; onClose: () => void; onSaved: () => void }) {
  const [search, setSearch] = useState("")
  const [results, setResults] = useState<CallUnit[]>([])
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState<CallUnit | null>(null)
  const [name, setName] = useState("")
  const [remember, setRemember] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A fresh form for each call
  useEffect(() => {
    if (!call) return
    setSearch("")
    setResults([])
    setPicked(call.candidates.length === 1 ? call.candidates[0] : null)
    setName(call.contact_name ?? "")
    setRemember(true)
    setError(null)
  }, [call])

  useEffect(() => {
    const text = search.trim()
    if (!text) {
      setResults([])
      return
    }
    let stale = false
    setSearching(true)
    const handle = setTimeout(async () => {
      try {
        const found = await api.getUnits({ search: text, limit: 8 })
        if (!stale) setResults(found.units.map((u) => ({ id: u.id, unit: u.unit, name: u.name, site_id: u.site_id, site_name: u.site_name })))
      } catch {
        if (!stale) setResults([])
      } finally {
        if (!stale) setSearching(false)
      }
    }, 200)
    return () => { stale = true; clearTimeout(handle) }
  }, [search])

  const save = async () => {
    if (!call || !picked) return
    setSaving(true)
    setError(null)
    try {
      await api.assignCall(call.id, {
        unit_id: picked.id, contact_name: name.trim() || null, remember_number: remember, whole_number: call.waiting !== undefined,
      })
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not assign the call")
    } finally {
      setSaving(false)
    }
  }

  const options = search.trim() ? results : call?.candidates ?? []

  return (
    <Dialog open={call !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{call?.waiting !== undefined ? "Which unit is this caller at?" : "Which unit was this call with?"}</DialogTitle>
          <DialogDescription>
            {call?.contact_number_display ?? "Unknown number"}
            {call?.contact_name && ` · ${call.contact_name}`}
            {call?.waiting !== undefined && ` · ${call.waiting} waiting ${call.waiting === 1 ? "call" : "calls"}`}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <div className="grid gap-1.5">
            <Label htmlFor="assign-search">Unit</Label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input id="assign-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by site and unit, e.g. 000027 214" className="pl-9" autoFocus autoComplete="off" />
              {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
            </div>
            {!search.trim() && (call?.candidates.length ?? 0) > 1 && (
              <p className="text-xs text-muted-foreground">This number is recorded at several units. Pick the one this call was about.</p>
            )}
            {options.length > 0 && (
              <ul className="max-h-52 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {options.map((u) => (
                  <li key={u.id}>
                    <button
                      type="button"
                      onClick={() => setPicked(u)}
                      className={cn("w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-secondary", picked?.id === u.id && "bg-secondary")}
                    >
                      <span>Unit {u.unit} <span className="text-muted-foreground">· {u.site_name}</span></span>
                      <span className="flex items-center gap-2">
                        <code className="text-xs text-muted-foreground">{u.name}</code>
                        {picked?.id === u.id && <Check className="h-4 w-4" />}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {search.trim() && !searching && results.length === 0 && <p className="text-xs text-muted-foreground">No units match.</p>}
            {picked && <p className="text-sm">Selected: <span className="font-medium">Unit {picked.unit}</span> at {picked.site_name}</p>}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="assign-name">Caller&apos;s name (optional)</Label>
            <Input id="assign-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={150} autoComplete="off" />
          </div>
          {call?.contact_number && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="mt-0.5 h-4 w-4" />
              <span>
                Remember this number for the unit
                <span className="block text-xs text-muted-foreground">
                  {call.waiting !== undefined ? "Future calls from it are matched without asking." : "Other calls from it are matched too, and so are future ones."}
                </span>
              </span>
            </label>
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!picked || saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Assign</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
