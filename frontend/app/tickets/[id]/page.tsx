"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { format, formatDistanceToNow } from "date-fns"
import { ArrowLeft, Check, ExternalLink, Loader2, Pencil, RotateCcw, X } from "lucide-react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { CallsTable } from "@/components/calls/calls-table"
import { UnitPicker } from "@/components/customers/unit-picker"
import { api, type TicketDetail, type TicketInput, type TicketUser } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { PRIORITIES, priorityLabel } from "@/lib/tickets"

const NOBODY = "none"

/** One ticket: what it is about, the conversation on it, who has it, and the calls behind it. */
export default function TicketPage() {
  const params = useParams<{ id: string }>()
  const id = Number(params.id)
  const { user, canWrite } = useAuth()
  const canEdit = canWrite("tickets:write")
  const [ticket, setTicket] = useState<TicketDetail | null>(null)
  const [people, setPeople] = useState<TicketUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // What is being edited in place: the title and details share one form
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState("")
  const [details, setDetails] = useState("")
  const [comment, setComment] = useState("")
  const [pickingUnit, setPickingUnit] = useState(false)

  const load = useCallback(async () => {
    try {
      setError(null)
      setTicket(await api.getTicket(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load the ticket")
    } finally {
      setLoading(false)
    }
  }, [id])
  useEffect(() => { load() }, [load])
  useEffect(() => { api.getTicketAssignees().then(setPeople).catch(() => setPeople([])) }, [])

  // Every change goes through here: the answer is the whole ticket again
  const change = async (work: () => Promise<TicketDetail>, after?: () => void) => {
    setBusy(true)
    setNotice(null)
    try {
      setTicket(await work())
      after?.()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Could not save the change")
    } finally {
      setBusy(false)
    }
  }
  const update = (body: TicketInput & { done?: boolean }, after?: () => void) => change(() => api.updateTicket(id, body), after)

  const startEditing = () => {
    if (!ticket) return
    setTitle(ticket.title)
    setDetails(ticket.details)
    setEditing(true)
  }

  const sendComment = (close: boolean) => {
    if (!comment.trim()) return
    change(() => api.addTicketComment(id, comment.trim(), close), () => setComment(""))
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />
      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />
          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <Link href="/tickets" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground w-fit">
              <ArrowLeft className="h-4 w-4" />Tickets
            </Link>

            {loading ? (
              <div className="flex items-center justify-center h-32"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
            ) : error || !ticket ? (
              <div className="bg-card rounded-lg border border-border p-6 text-center text-sm text-destructive">{error ?? "Ticket not found"}</div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="min-w-0">
                    <h1 className="text-xl font-semibold tracking-tight text-foreground break-words">{ticket.title}</h1>
                    <p className="text-sm font-medium text-muted-foreground">
                      {ticket.identifier} · {ticket.done ? "Closed" : "Open"} · opened {formatDistanceToNow(new Date(ticket.opened_at), { addSuffix: true })}
                      {ticket.created_by && ` by ${ticket.created_by}`}
                      {ticket.done && ticket.closed_at && ` · closed ${formatDistanceToNow(new Date(ticket.closed_at), { addSuffix: true })}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {ticket.vikunja_url && (
                      <a href={ticket.vikunja_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground hover:underline">
                        Open in Vikunja<ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {canEdit && (ticket.done ? (
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => update({ done: false })}><RotateCcw className="h-4 w-4 mr-2" />Reopen</Button>
                    ) : (
                      <Button size="sm" disabled={busy} onClick={() => update({ done: true })}><Check className="h-4 w-4 mr-2" />Close ticket</Button>
                    ))}
                  </div>
                </div>

                {notice && (
                  <div className="bg-secondary rounded-lg px-4 py-2 text-sm flex items-center justify-between gap-3">
                    <span>{notice}</span>
                    <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-muted-foreground hover:text-foreground"><X className="h-4 w-4" /></button>
                  </div>
                )}

                <div className="grid gap-4 lg:grid-cols-3 items-start">
                  <div className="lg:col-span-2 flex flex-col gap-4 min-w-0">
                    <div className="bg-card rounded-lg border border-border p-4">
                      <div className="flex items-center justify-between gap-3 mb-3">
                        <h3 className="text-sm font-medium">Details</h3>
                        {canEdit && !editing && (
                          <Button variant="ghost" size="sm" className="h-7" onClick={startEditing}><Pencil className="h-3.5 w-3.5 mr-1.5" />Edit</Button>
                        )}
                      </div>
                      {editing ? (
                        <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); if (title.trim()) update({ title: title.trim(), details }, () => setEditing(false)) }}>
                          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={250} aria-label="Title" autoFocus />
                          <Textarea value={details} onChange={(e) => setDetails(e.target.value)} maxLength={20000} rows={8} aria-label="Details" />
                          <div className="flex items-center gap-2">
                            <Button type="submit" size="sm" disabled={busy || !title.trim()}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save</Button>
                            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(false)}>Cancel</Button>
                          </div>
                        </form>
                      ) : ticket.details ? (
                        <p className="text-sm whitespace-pre-wrap break-words">{ticket.details}</p>
                      ) : (
                        <p className="text-sm text-muted-foreground">No details were written.</p>
                      )}
                    </div>

                    <div className="bg-card rounded-lg border border-border overflow-hidden">
                      <div className="p-4 border-b border-border"><h3 className="text-sm font-medium">Comments ({ticket.comments.length})</h3></div>
                      {ticket.comments.length > 0 && (
                        <ul className="divide-y divide-border">
                          {ticket.comments.map((c) => (
                            <li key={c.id} className="p-4">
                              <p className="text-xs text-muted-foreground">
                                <span className="text-sm font-medium text-foreground">{c.author}</span>
                                {c.created_at && <span title={format(new Date(c.created_at), "PPpp")}> · {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</span>}
                              </p>
                              <p className="mt-1 text-sm whitespace-pre-wrap break-words">{c.text}</p>
                            </li>
                          ))}
                        </ul>
                      )}
                      {canEdit ? (
                        <form className="p-4 grid gap-3 border-t border-border first:border-t-0" onSubmit={(e) => { e.preventDefault(); sendComment(false) }}>
                          <Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={20000} rows={3} placeholder="What happened, or what happens next" aria-label="New comment" />
                          <div className="flex items-center gap-2">
                            <Button type="submit" size="sm" disabled={busy || !comment.trim()}>Comment</Button>
                            {!ticket.done && <Button type="button" variant="outline" size="sm" disabled={busy || !comment.trim()} onClick={() => sendComment(true)}>Comment and close</Button>}
                          </div>
                        </form>
                      ) : ticket.comments.length === 0 && (
                        <p className="p-4 text-sm text-muted-foreground">No comments yet.</p>
                      )}
                    </div>

                    {ticket.linked_calls.length > 0 && (
                      <div className="bg-card rounded-lg border border-border overflow-hidden">
                        <div className="p-4 border-b border-border"><h3 className="text-sm font-medium">Calls ({ticket.linked_calls.length})</h3></div>
                        <CallsTable
                          calls={ticket.linked_calls}
                          showUnit={false}
                          showTicket={false}
                          expandAll
                          onUnlink={canEdit ? async (call) => {
                            try {
                              await api.setCallTicket(call.id, null)
                              await load()
                            } catch (e) {
                              setNotice(e instanceof Error ? e.message : "Could not remove the call")
                            }
                          } : undefined}
                        />
                      </div>
                    )}
                  </div>

                  <div className="bg-card rounded-lg border border-border p-4">
                    <dl className="grid gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-muted-foreground mb-1">Assigned to</dt>
                        <dd>
                          {canEdit ? (
                            <Select value={ticket.assignee ? String(ticket.assignee.id) : NOBODY} onValueChange={(v) => update({ assignee_id: v === NOBODY ? null : Number(v) })} disabled={busy}>
                              <SelectTrigger className="h-8 text-sm" aria-label="Assigned to"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value={NOBODY}>Nobody yet</SelectItem>
                                {people.map((p) => <SelectItem key={p.id} value={String(p.id)}>{p.username}{user?.id === p.id ? " (you)" : ""}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          ) : ticket.assignee?.username ?? <span className="text-muted-foreground">Nobody yet</span>}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground mb-1">Priority</dt>
                        <dd>
                          {canEdit ? (
                            <Select value={String(ticket.priority)} onValueChange={(v) => update({ priority: Number(v) })} disabled={busy}>
                              <SelectTrigger className="h-8 text-sm" aria-label="Priority"><SelectValue /></SelectTrigger>
                              <SelectContent>{PRIORITIES.map((p) => <SelectItem key={p.value} value={String(p.value)}>{p.label}</SelectItem>)}</SelectContent>
                            </Select>
                          ) : priorityLabel(ticket.priority)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted-foreground mb-1">Unit</dt>
                        <dd>
                          {pickingUnit ? (
                            <div className="grid gap-2">
                              <UnitPicker id="ticket-unit" picked={ticket.unit} autoFocus onPick={(u) => update({ unit_id: u.id }, () => setPickingUnit(false))} />
                              <Button variant="outline" size="sm" className="w-fit" onClick={() => setPickingUnit(false)}>Cancel</Button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              {ticket.unit ? (
                                <span>
                                  <Link href={`/customers/${ticket.unit.id}`} className="font-medium hover:underline">Unit {ticket.unit.unit}</Link>
                                  <span className="text-muted-foreground"> · {ticket.unit.site_name}</span>
                                </span>
                              ) : <span className="text-muted-foreground">No unit yet</span>}
                              {canEdit && <Button variant="ghost" size="sm" className="h-7" onClick={() => setPickingUnit(true)}>{ticket.unit ? "Change" : "Choose"}</Button>}
                            </div>
                          )}
                        </dd>
                      </div>
                      {(ticket.contact_number_display || ticket.contact_name) && (
                        <div>
                          <dt className="text-xs text-muted-foreground mb-1">Caller</dt>
                          <dd>
                            {ticket.contact_number && <a href={`tel:+${ticket.contact_number}`} className="tabular-nums hover:underline">{ticket.contact_number_display}</a>}
                            {ticket.contact_name && <span className="block text-muted-foreground">{ticket.contact_name}</span>}
                          </dd>
                        </div>
                      )}
                      <div>
                        <dt className="text-xs text-muted-foreground mb-1">Last change</dt>
                        <dd title={format(new Date(ticket.updated_at), "PPpp")}>{formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true })}</dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
