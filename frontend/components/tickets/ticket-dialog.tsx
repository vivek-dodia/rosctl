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
import { api, type Call, type CallUnit, type TicketDetail, type TicketUser } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { PRIORITIES, ticketTitleFromCall } from "@/lib/tickets"

/** What the ticket starts from: a call (its unit, caller and note carry over), a unit, or nothing. */
export interface TicketStart {
  call?: Call
  unit?: CallUnit
}

const NOBODY = "none"

/** Open a ticket. From a call, the title and details start from the agent's note and the call is linked. */
export function NewTicketDialog({ start, onClose, onCreated }: { start: TicketStart | null; onClose: () => void; onCreated: (ticket: TicketDetail) => void }) {
  const { user } = useAuth()
  const [title, setTitle] = useState("")
  const [details, setDetails] = useState("")
  const [priority, setPriority] = useState("2")
  const [assignee, setAssignee] = useState(NOBODY)
  const [unit, setUnit] = useState<CallUnit | null>(null)
  const [people, setPeople] = useState<TicketUser[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A fresh form each time it opens
  useEffect(() => {
    if (!start) return
    setTitle(start.call ? ticketTitleFromCall(start.call) : "")
    setDetails(start.call ? [start.call.notes, start.call.voicemail_text && `Voicemail: ${start.call.voicemail_text}`].filter(Boolean).join("\n\n") : "")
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
          <DialogTitle>New ticket</DialogTitle>
          <DialogDescription>
            {call ? `From the call with ${call.contact_number_display ?? "a hidden number"}${call.contact_name ? ` · ${call.contact_name}` : ""}. The call is linked to the ticket.` : "Support work to track on a unit."}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-title">Title</Label>
            <Input id="ticket-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} autoFocus autoComplete="off" placeholder="No internet since this morning" />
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
