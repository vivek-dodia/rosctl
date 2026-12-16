"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { ChevronRight, ExternalLink, MessageSquareText, PhoneIncoming, PhoneMissed, PhoneOutgoing, Voicemail } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Call } from "@/lib/api"
import { callConnected, callHasDetail, callKind, formatCallLength } from "@/lib/calls"
import { cn } from "@/lib/utils"
import { Transcript } from "./transcript"

function KindIcon({ call }: { call: Call }) {
  if (call.call_type === "voicemail") return <Voicemail className="h-4 w-4 text-amber-500" />
  if (!callConnected(call)) return <PhoneMissed className="h-4 w-4 text-red-500" />
  return call.direction === "incoming" ? <PhoneIncoming className="h-4 w-4 text-emerald-500" /> : <PhoneOutgoing className="h-4 w-4 text-muted-foreground" />
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm whitespace-pre-wrap break-words">{children}</dd>
    </div>
  )
}

/**
 * Calls as rows, newest first; a row opens to its notes, voicemail text, summary and transcript.
 * `onAssign` / `onIgnore` are left out where the viewer may not edit, and `showUnit` on a unit's own page.
 */
export function CallsTable({ calls, showUnit = true, showTicket, expandAll, onUnlink, onTicket, onAssign, onConfirm, onIgnore, onNumber, names, onSaveNumber }: {
  calls: Call[]
  showUnit?: boolean
  showTicket?: boolean               // the Ticket column; by default shown when a ticket can be opened or a call has one
  onTicket?: (call: Call) => void    // open a ticket from this call, or add it to one
  expandAll?: boolean                // every call's notes and transcript open from the start (a ticket's page)
  onUnlink?: (call: Call) => void    // on a ticket's page: take the call off the ticket
  onAssign?: (call: Call) => void
  onConfirm?: (call: Call) => void   // accept the call's only candidate
  onNumber?: (number: string) => void // show this number's calls
  names?: Record<string, string>     // on a unit's page: its contacts' names by number
  onSaveNumber?: (call: Call) => void // on a unit's page: record a number the unit does not have yet
  onIgnore?: (call: Call, ignored: boolean) => void
}) {
  const [open, setOpen] = useState<number | null>(null)
  const withTicket = showTicket ?? (onTicket !== undefined || calls.some((c) => c.ticket))
  const columns = 6 + (showUnit ? 1 : 0) + (withTicket ? 1 : 0) + (onUnlink ? 1 : 0)

  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-8" />
          <TableHead>When</TableHead>
          <TableHead>Call</TableHead>
          <TableHead>Number</TableHead>
          <TableHead>Agent</TableHead>
          <TableHead className="text-right">Length</TableHead>
          {showUnit && <TableHead>Unit</TableHead>}
          {withTicket && <TableHead>Ticket</TableHead>}
          {onUnlink && <TableHead className="w-20" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {calls.map((c) => {
          const detail = callHasDetail(c)
          const isOpen = detail && (expandAll ? open !== c.id : open === c.id)
          const when = new Date(c.started_at)
          return (
            <Fragment key={c.id}>
              <TableRow className={cn(c.ignored && "opacity-60")}>
                <TableCell className="pr-0">
                  {detail && (
                    <button onClick={() => setOpen(expandAll ? (isOpen ? c.id : null) : isOpen ? null : c.id)} aria-expanded={isOpen} aria-label={isOpen ? "Hide call details" : "Show call details"} className="text-muted-foreground hover:text-foreground">
                      <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
                    </button>
                  )}
                </TableCell>
                <TableCell className="text-sm whitespace-nowrap" title={format(when, "PPpp")}>
                  {formatDistanceToNow(when, { addSuffix: true })}
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-2 text-sm whitespace-nowrap"><KindIcon call={c} />{callKind(c)}</span>
                  {c.line_name && <span className="block text-xs text-muted-foreground pl-6">{c.line_name}</span>}
                </TableCell>
                <TableCell className="text-sm tabular-nums whitespace-nowrap">
                  {!c.contact_number_display ? <span className="text-muted-foreground">hidden</span>
                    : onNumber && c.contact_number ? (
                      <button onClick={() => onNumber(c.contact_number!)} className="hover:underline tabular-nums" title="Show every call with this number">{c.contact_number_display}</button>
                    ) : c.contact_number_display}
                  {names && c.contact_number && c.contact_number in names ? (
                    <span className="block text-xs text-muted-foreground">{names[c.contact_number] || "saved contact"}</span>
                  ) : onSaveNumber && c.contact_number ? (
                    <button onClick={() => onSaveNumber(c)} className="block text-xs text-muted-foreground hover:text-foreground hover:underline">Save as a contact</button>
                  ) : c.contact_name ? (
                    <span className="block text-xs text-muted-foreground">{c.contact_name}</span>
                  ) : null}
                </TableCell>
                <TableCell className="text-sm">{c.agent_name ?? <span className="text-muted-foreground">—</span>}</TableCell>
                <TableCell className="text-sm tabular-nums text-right whitespace-nowrap">
                  {c.transcript && <MessageSquareText className="inline h-3.5 w-3.5 mr-1.5 text-muted-foreground" aria-label="Has a transcript" />}
                  {formatCallLength(c.duration_seconds)}
                </TableCell>
                {showUnit && (
                  <TableCell>
                    <div className="flex items-center justify-between gap-2">
                      {c.unit ? (
                        <span className="text-sm">
                          <Link href={`/customers/${c.unit.id}`} className="font-medium hover:underline">Unit {c.unit.unit}</Link>
                          <span className="text-muted-foreground"> · {c.unit.site_name}</span>
                        </span>
                      ) : c.ignored ? (
                        <span className="text-sm text-muted-foreground">set aside</span>
                      ) : c.candidates.length === 1 ? (
                        <span className="text-sm" title={c.candidates[0].reason === "note" ? "The agent's note names this unit" : "This number is recorded at this unit"}>
                          <span className="text-muted-foreground">Suggested: </span>
                          <Link href={`/customers/${c.candidates[0].id}`} className="hover:underline">Unit {c.candidates[0].unit}</Link>
                          <span className="text-muted-foreground"> · {c.candidates[0].site_name}</span>
                        </span>
                      ) : c.candidates.length > 1 ? (
                        <span className="text-sm text-muted-foreground">{c.candidates.length} possible units</span>
                      ) : c.noted_account ? (
                        <span className="text-sm text-muted-foreground" title="The agent's note names this account, but rosctl has no unit for it. Add the property's units in NetBox.">
                      note names <span className="text-foreground">{c.noted_account}</span>
                    </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                      <span className="flex items-center gap-1 shrink-0">
                        {onConfirm && !c.unit && c.candidates.length === 1 && (
                          <Button size="sm" className="h-7" onClick={() => onConfirm(c)}>Confirm</Button>
                        )}
                        {onAssign && (
                          <Button variant={c.unit || c.ignored || c.candidates.length === 1 ? "ghost" : "outline"} size="sm" className="h-7" onClick={() => onAssign(c)}>
                            {c.unit ? "Change" : c.candidates.length === 1 ? "Other" : "Assign"}
                          </Button>
                        )}
                        {onIgnore && !c.unit && (
                          <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onIgnore(c, !c.ignored)} title={c.ignored ? "Put this number back in the queue" : "Not a customer: set aside every call from this number"}>
                            {c.ignored ? "Restore" : "Set aside"}
                          </Button>
                        )}
                      </span>
                    </div>
                  </TableCell>
                )}
                {withTicket && (
                  <TableCell className="text-sm whitespace-nowrap">
                    {c.ticket ? (
                      <Link href={`/tickets/${c.ticket.id}`} className={cn("font-medium tabular-nums hover:underline", c.ticket.done && "text-muted-foreground font-normal")} title={`${c.ticket.title}${c.ticket.done ? " (closed)" : ""}`}>
                        {c.ticket.identifier}
                      </Link>
                    ) : (
                      <>
                        {onTicket && !c.ignored && (
                          <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onTicket(c)} title="Open a ticket from this call, or add the call to an open one">Ticket</Button>
                        )}
                        {c.open_ticket && (
                          <Link href={`/tickets/${c.open_ticket.id}`} className="block px-3 text-xs text-amber-600 dark:text-amber-500 tabular-nums hover:underline" title={`Already open for this ${c.unit ? "unit" : "number"}: ${c.open_ticket.title}`}>
                            {c.open_ticket.identifier} open
                          </Link>
                        )}
                      </>
                    )}
                  </TableCell>
                )}
                {onUnlink && (
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onUnlink(c)} title="Take this call off the ticket">Remove</Button>
                  </TableCell>
                )}
              </TableRow>
              {isOpen && (
                <TableRow className="hover:bg-transparent bg-muted/30">
                  <TableCell />
                  <TableCell colSpan={columns - 1} className="py-3">
                    <dl className="grid gap-3 max-w-4xl">
                      {c.disposition && <Detail label="Outcome">{c.disposition}</Detail>}
                      {c.notes && <Detail label="Agent notes">{c.notes}</Detail>}
                      {c.voicemail_text && <Detail label="Voicemail">{c.voicemail_text}</Detail>}
                      {c.summary && <Detail label="Summary">{c.summary}</Detail>}
                      {c.transcript && <Detail label="Transcript"><Transcript text={c.transcript} /></Detail>}
                      {c.recording_url && (
                        <Detail label="Recording">
                          <a href={c.recording_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 hover:underline">
                            Open in JustCall<ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Detail>
                      )}
                    </dl>
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          )
        })}
      </TableBody>
    </Table>
  )
}
