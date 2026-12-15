"use client"

import { useEffect, useState } from "react"
import { Loader2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { UnitPicker } from "@/components/customers/unit-picker"
import { api, type Call, type CallUnit, type Ticket, type TicketDetail, type TicketUser } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { PRIORITIES, ticketTitleFromCall } from "@/lib/tickets"

/** What the ticket starts from: a call (its unit, caller and note carry over), a unit, or nothing. */
export interface TicketStart {
  call?: Call
  unit?: CallUnit
}

const NOBODY = "none"

/**
 * Open a ticket. From a call, the title and details start from the agent's note and the call is
 * linked; open tickets for the same unit or caller are offered first, so a repeat call can join one.
 */
export function NewTicketDialog({ start, onClose, onCreated, onLinked }: {
  start: TicketStart | null
  onClose: () => void
  onCreated: (ticket: TicketDetail) => void
  onLinked?: (ticket: Ticket) => void     // the call was added to a ticket that already existed
}) {
  const { user } = useAuth()
  const [title, setTitle] = useState("")
  const [details, setDetails] = useState("")
  const [priority, setPriority] = useState("2")
  const [assignee, setAssignee] = useState(NOBODY)
  const [unit, setUnit] = useState<CallUnit | null>(null)
  const [people, setPeople] = useState<TicketUser[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [existing, setExisting] = useState<Ticket[]>([])
  const [find, setFind] = useState("")

  // Open tickets this call may belong to: the unit's and the caller's, or whatever is searched for
  useEffect(() => {
    const call = start?.call
    if (!call) {
      setExisting([])
      return
    }
    let stale = false
    const text = find.trim()
    const handle = setTimeout(async () => {
      try {
        const lists = await Promise.all(text ? [api.getTickets({ state: "open", search: text, limit: 6 })] : [
          ...(call.unit ? [api.getTickets({ state: "open", unit_id: call.unit.id, limit: 6 })] : []),
          ...(call.contact_number ? [api.getTickets({ state: "open", search: call.contact_number, limit: 6 })] : []),
        ])
        const seen = new Set<number>()
        if (!stale) setExisting(lists.flatMap((l) => l.tickets).filter((t) => !seen.has(t.id) && seen.add(t.id)))
      } catch {
        if (!stale) setExisting([])
      }
    }, text ? 200 : 0)
    return () => { stale = true; clearTimeout(handle) }
  }, [start, find])

  const addTo = async (ticket: Ticket) => {
    if (!start?.call) return
    setSaving(true)
    setError(null)
    try {
      await api.setCallTicket(start.call.id, ticket.id)
      onLinked?.(ticket)
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add the call to the ticket")
    } finally {
      setSaving(false)
    }
  }

  // A fresh form each time it opens
  useEffect(() => {
    if (!start) return
    setTitle(start.call ? ticketTitleFromCall(start.call) : "")
    setDetails(start.call ? [start.call.notes, start.call.voicemail_text && `Voicemail: ${start.call.voicemail_text}`, start.call.summary && `Call summary: ${start.call.summary}`].filter(Boolean).join("\n\n") : "")
    setFind("")
    setPriority("2")
    setAssignee(user ? String(user.id) : NOBODY)
    setUnit(start.call?.unit ?? start.unit ?? null)
    setError(null)
    api.getTicketAssignees().then(setPeople).catch(() => setPeople([]))
  }, [start, user])

  const save = async () => {
    if (!start || !title.trim()) return
    setSaving(true)
    setError(null)
    try {
      onCreated(await api.createTicket({
        title: title.trim(), details: details.trim() || null, priority: Number(priority), unit_id: unit?.id ?? null,
        assignee_id: assignee === NOBODY ? null : Number(assignee), call_id: start.call?.id ?? null,
      }))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the ticket")
    } finally {
      setSaving(false)
    }
  }

  const call = start?.call

  return (
    <Dialog open={start !== null} onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{call && onLinked ? "Ticket for this call" : "New ticket"}</DialogTitle>
          <DialogDescription>
            {call ? `The call with ${call.contact_number_display ?? "a hidden number"}${call.contact_name ? ` · ${call.contact_name}` : ""} is linked to the ticket, with its notes, voicemail, transcript and recording.` : "Support work to track on a unit."}
          </DialogDescription>
        </DialogHeader>
        {call && onLinked && (
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-find">Add to an open ticket</Label>
            <Input id="ticket-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search open tickets by number, title or unit" autoComplete="off" />
            {existing.length > 0 ? (
              <ul className="max-h-40 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                {existing.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium tabular-nums">{t.identifier}</span> <span className="line-clamp-1 inline">{t.title}</span>
                      <span className="block text-xs text-muted-foreground">
                        {t.unit ? `Unit ${t.unit.unit} · ${t.unit.site_name}` : "no unit"} · {t.assignee?.username ?? "nobody"} · {t.calls} {t.calls === 1 ? "call" : "calls"}
                      </span>
                    </span>
                    <Button type="button" variant="outline" size="sm" className="h-7 shrink-0" disabled={saving} onClick={() => addTo(t)}>Add call</Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">{find.trim() ? "No open tickets match." : "No open ticket for this unit or caller. Open a new one below."}</p>
            )}
            <p className="pt-2 text-sm font-medium border-t border-border mt-2">Or open a new ticket</p>
          </div>
        )}
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-title">Title</Label>
            <Input id="ticket-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} autoFocus={!(call && onLinked)} autoComplete="off" placeholder="No internet since this morning" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-details">Details</Label>
            <Textarea id="ticket-details" value={details} onChange={(e) => setDetails(e.target.value)} maxLength={20000} rows={5} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="ticket-priority">Priority</Label>
              <Select value={priority} onValueChange={setPriority}>
                <SelectTrigger id="ticket-priority"><SelectValue /></SelectTrigger>
                <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p.value} value={String(p.value)}>{p.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ticket-assignee">Assigned to</Label>
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger id="ticket-assignee"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NOBODY}>Nobody yet</SelectItem>
                  {people.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.username}{user?.id === p.id ? " (you)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-unit">Unit</Label>
            {unit ? (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                <span>Unit {unit.unit} <span className="text-muted-foreground">· {unit.site_name}</span></span>
                <button type="button" onClick={() => setUnit(null)} aria-label="Choose another unit" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
              </div>
            ) : (
              <>
                <UnitPicker id="ticket-unit" picked={unit} onPick={setUnit} />
                <p className="text-xs text-muted-foreground">Optional. A ticket without a unit can be placed later.</p>
              </>
            )}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!title.trim() || saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Open ticket</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
