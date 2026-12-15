"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { formatDistanceToNow } from "date-fns"
import { ArrowLeft, Building2, Loader2, Mail, Pencil, Phone, Plus, Trash2, UserRound } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { api, type Call, type TicketList, type UnitContact, type UnitDetail } from "@/lib/api"
import { CallsTable } from "@/components/calls/calls-table"
import { TicketsTable } from "@/components/tickets/tickets-table"
import { NewTicketDialog, type TicketStart } from "@/components/tickets/ticket-dialog"
import { useAuth } from "@/contexts/auth-context"

const SOURCE_LABEL: Record<string, string> = { manual: "added by hand", call: "from a call", splynx: "from Splynx" }
const EMPTY = { name: "", phone: "", email: "", notes: "" }

/** One unit: where it is, and the people reachable there. Contacts are edited here; the unit itself lives in NetBox. */
export default function UnitPage() {
  const params = useParams<{ id: string }>()
  const id = Number(params.id)
  const { canWrite } = useAuth()
  const canEdit = canWrite("customers:write")
  const canTicket = canWrite("tickets:write")
  const [tickets, setTickets] = useState<TicketList | null>(null)
  const [ticketing, setTicketing] = useState<TicketStart | null>(null)
  const [unit, setUnit] = useState<UnitDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // The contact form: null = closed, "new" = adding, otherwise the contact being edited
  const [editing, setEditing] = useState<UnitContact | "new" | null>(null)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [armedDelete, setArmedDelete] = useState<number | null>(null)

  const [calls, setCalls] = useState<{ calls: Call[]; total: number } | null>(null)

  const load = useCallback(async () => {
    try {
      setError(null)
      api.getCalls({ unit_id: id, limit: 25 }).then(setCalls).catch(() => setCalls(null))
      api.getTickets({ unit_id: id, state: "all", limit: 25 }).then(setTickets).catch(() => setTickets(null))
      setUnit(await api.getUnit(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load the unit")
    } finally {
      setLoading(false)
    }
  }, [id])
  useEffect(() => { load() }, [load])

  const openForm = (contact: UnitContact | "new") => {
    setForm(contact === "new" ? EMPTY : {
      name: contact.name ?? "", phone: contact.phone_display ?? contact.phone ?? "", email: contact.email ?? "", notes: contact.notes ?? "",
    })
    setFormError(null)
    setEditing(contact)
  }

  const save = async () => {
    if (!editing) return
    setSaving(true)
    setFormError(null)
    try {
      if (editing === "new") await api.addUnitContact(id, form)
      else await api.updateUnitContact(editing.id, form)
      setEditing(null)
      await load()
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save the contact")
    } finally {
      setSaving(false)
    }
  }

  // A call's number the unit does not have yet: saved as a contact, named as JustCall names it
  const saveNumber = async (call: Call) => {
    try {
      await api.addUnitContact(id, { phone: call.contact_number, name: call.contact_name })
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the number")
    }
  }

  // Two clicks to delete: the first arms the button, the second removes the contact
  const remove = async (contact: UnitContact) => {
    if (armedDelete !== contact.id) {
      setArmedDelete(contact.id)
      return
    }
    setArmedDelete(null)
    try {
      await api.deleteUnitContact(contact.id)
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete the contact")
    }
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0">
                <Link href={unit ? `/customers?site=${unit.site_id}` : "/customers"} aria-label="Back to customers"><ArrowLeft className="h-4 w-4" /></Link>
              </Button>
              <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight text-foreground truncate">{unit ? `Unit ${unit.unit}` : "Unit"}</h1>
                <p className="text-sm font-medium text-muted-foreground truncate">
                  {unit ? <>Site <Link href={`/sites/${unit.site_id}`} className="hover:underline text-foreground">{unit.site_name}</Link>{unit.building_code && ` · building ${unit.building_code}`}</> : "Customer"}
                </p>
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : !unit ? (
              <div className="bg-destructive/10 rounded-lg p-4 text-sm text-destructive">{error ?? "Unit not found"}</div>
            ) : (
              <>
                {error && <div className="bg-destructive/10 rounded-lg p-4 text-sm text-destructive">{error}</div>}
                {unit.removed && (
                  <div className="bg-secondary rounded-lg px-4 py-2 text-sm text-muted-foreground">
                    This unit is no longer in NetBox. It is kept here so its contacts and history are not lost.
                  </div>
                )}

                <div className="bg-card rounded-lg border border-border p-4">
                  <div className="flex items-center gap-2 mb-3"><Building2 className="h-4 w-4 text-muted-foreground" /><h3 className="text-sm font-medium">Unit</h3></div>
                  <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                    <div><dt className="text-xs text-muted-foreground">Unit</dt><dd className="font-medium">{unit.unit}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">Site</dt><dd><Link href={`/sites/${unit.site_id}`} className="hover:underline">{unit.site_name}</Link></dd></div>
                    <div className="min-w-0"><dt className="text-xs text-muted-foreground">Building</dt><dd className="truncate" title={unit.building_name ?? undefined}>{[unit.building_code, unit.building_name].filter(Boolean).join(" · ") || "—"}</dd></div>
                    <div><dt className="text-xs text-muted-foreground">NetBox name</dt><dd><code className="text-xs">{unit.name}</code></dd></div>
                    <div><dt className="text-xs text-muted-foreground">Description</dt><dd>{unit.description || "—"}</dd></div>
                  </dl>
                </div>

                <div className="bg-card rounded-lg border border-border overflow-hidden">
                  <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                    <h3 className="text-sm font-medium">Contacts ({unit.contacts.length})</h3>
                    {canEdit && (
                      <Button size="sm" onClick={() => openForm("new")}><Plus className="h-4 w-4 mr-1" />Add contact</Button>
                    )}
                  </div>
                  {unit.contacts.length === 0 ? (
                    <div className="p-8 text-center text-sm text-muted-foreground">
                      Nobody is linked to this unit yet.{canEdit && " Add a contact when someone calls from it, and their number will be recognised next time."}
                    </div>
                  ) : (
                    <ul className="divide-y divide-border">
                      {unit.contacts.map((c) => (
                        <li key={c.id} className="p-4 flex items-start gap-4">
                          <div className="p-2 rounded-lg bg-muted shrink-0"><UserRound className="h-4 w-4" /></div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{c.name || <span className="text-muted-foreground font-normal">No name</span>}</p>
                            <div className="mt-1 flex items-center gap-x-5 gap-y-1 flex-wrap text-sm">
                              {c.phone && <a href={`tel:+${c.phone}`} className="inline-flex items-center gap-1.5 hover:underline tabular-nums"><Phone className="h-3.5 w-3.5 text-muted-foreground" />{c.phone_display}</a>}
                              {c.email && <a href={`mailto:${c.email}`} className="inline-flex items-center gap-1.5 hover:underline"><Mail className="h-3.5 w-3.5 text-muted-foreground" />{c.email}</a>}
                            </div>
                            {c.notes && <p className="mt-2 text-sm text-muted-foreground whitespace-pre-wrap">{c.notes}</p>}
                            <p className="mt-2 text-xs text-muted-foreground">
                              {SOURCE_LABEL[c.source] ?? c.source} · confirmed {formatDistanceToNow(new Date(c.confirmed_at), { addSuffix: true })}
                            </p>
                          </div>
                          {canEdit && (
                            <div className="flex items-center gap-1 shrink-0">
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={`Edit ${c.name ?? "contact"}`} onClick={() => openForm(c)}><Pencil className="h-4 w-4" /></Button>
                              {armedDelete === c.id ? (
                                <Button variant="destructive" size="sm" onClick={() => remove(c)} onBlur={() => setArmedDelete(null)}>Delete?</Button>
                              ) : (
                                <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-red-500 hover:text-red-600" aria-label={`Delete ${c.name ?? "contact"}`} onClick={() => remove(c)}><Trash2 className="h-4 w-4" /></Button>
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {tickets && (tickets.total > 0 || (tickets.enabled && canTicket)) && (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                      <h3 className="text-sm font-medium">
                        Tickets ({tickets.total.toLocaleString()})
                        {tickets.total > 0 && <span className="text-muted-foreground font-normal"> · {tickets.tickets.filter((t) => !t.done).length} open</span>}
                      </h3>
                      {tickets.enabled && canTicket && !unit.removed && (
                        <Button size="sm" variant="outline" onClick={() => setTicketing({ unit: { id: unit.id, unit: unit.unit, name: unit.name, site_id: unit.site_id, site_name: unit.site_name } })}>
                          <Plus className="h-4 w-4 mr-1" />New ticket
                        </Button>
                      )}
                    </div>
                    {tickets.total === 0 ? (
                      <div className="p-6 text-center text-sm text-muted-foreground">No tickets for this unit.</div>
                    ) : (
                      <TicketsTable tickets={tickets.tickets} showUnit={false} />
                    )}
                  </div>
                )}

                {calls && calls.total > 0 && (
                  <div className="bg-card rounded-lg border border-border overflow-hidden">
                    <div className="p-4 border-b border-border flex items-center justify-between gap-3">
                      <h3 className="text-sm font-medium">
                        Calls ({calls.total.toLocaleString()})
                        {calls.total > calls.calls.length && <span className="text-muted-foreground font-normal"> · latest {calls.calls.length}</span>}
                      </h3>
                      <Link href={`/calls?state=matched&q=${encodeURIComponent(unit.name)}`} className="text-sm text-muted-foreground hover:text-foreground hover:underline">Open in Calls</Link>
                    </div>
                    <CallsTable
                      calls={calls.calls}
                      showUnit={false}
                      names={Object.fromEntries(unit.contacts.filter((c) => c.phone).map((c) => [c.phone as string, c.name ?? ""]))}
                      onSaveNumber={canEdit ? saveNumber : undefined}
                      onTicket={tickets?.enabled && canTicket ? (call) => setTicketing({ call }) : undefined}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <NewTicketDialog start={ticketing} onClose={() => setTicketing(null)} onCreated={() => { setTicketing(null); load() }} onLinked={() => { setTicketing(null); load() }} />

      <Dialog open={editing !== null} onOpenChange={(open) => { if (!open) setEditing(null) }}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing === "new" ? "Add contact" : "Edit contact"}</DialogTitle></DialogHeader>
          <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); save() }}>
            <div className="grid gap-1.5">
              <Label htmlFor="contact-name">Name</Label>
              <Input id="contact-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} maxLength={150} autoFocus />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="contact-phone">Phone number</Label>
              <Input id="contact-phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="(954) 555-0142" maxLength={40} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="contact-email">Email</Label>
              <Input id="contact-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} maxLength={255} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="contact-notes">Notes</Label>
              <Textarea id="contact-notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} maxLength={2000} rows={3} />
            </div>
            {formError && <p className="text-sm text-destructive">{formError}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
