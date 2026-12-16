"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Callback } from "@/lib/api"

/**
 * Callers to ring back: they called without getting through and nobody has spoken to them
 * since. A row leaves the list by itself once a call with the number connects. Set aside is
 * only offered for a number with no unit: a known customer is taken off the list with Done.
 */
export function CallbacksTable({ callbacks, onNumber, onDone, onIgnore }: {
  callbacks: Callback[]
  onNumber?: (number: string) => void
  onDone?: (callback: Callback) => void
  onIgnore?: (callback: Callback) => void
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Number</TableHead>
          <TableHead>Last tried to reach us</TableHead>
          <TableHead className="text-right">Times</TableHead>
          <TableHead>Voicemail</TableHead>
          <TableHead>We tried back</TableHead>
          <TableHead>Unit</TableHead>
          {(onDone || onIgnore) && <TableHead className="w-40" />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {callbacks.map((c) => {
          const last = new Date(c.last_missed_at)
          return (
            <TableRow key={c.contact_number}>
              <TableCell className="text-sm tabular-nums whitespace-nowrap">
                {onNumber ? (
                  <button onClick={() => onNumber(c.contact_number)} className="hover:underline" title="Show this number's calls">{c.contact_number_display ?? c.contact_number}</button>
                ) : (c.contact_number_display ?? c.contact_number)}
                {c.contact_name && <span className="block text-xs text-muted-foreground">{c.contact_name}</span>}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap" title={format(last, "PPpp")}>
                {formatDistanceToNow(last, { addSuffix: true })}
                <span className="block text-xs text-muted-foreground">{c.kind}{c.line_name ? ` · ${c.line_name}` : ""}</span>
              </TableCell>
              <TableCell className="text-sm tabular-nums text-right">{c.missed}</TableCell>
              <TableCell className="text-sm text-muted-foreground max-w-[340px]">
                {c.voicemail_text ? <span className="line-clamp-2" title={c.voicemail_text}>{c.voicemail_text}</span> : "—"}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {c.attempts > 0 && c.last_attempt_at ? (
                  <span title={format(new Date(c.last_attempt_at), "PPpp")}>
                    {c.attempts === 1 ? "once" : `${c.attempts} times`}, no answer
                    <span className="block text-xs text-muted-foreground">{formatDistanceToNow(new Date(c.last_attempt_at), { addSuffix: true })}</span>
                  </span>
                ) : <span className="text-muted-foreground">not yet</span>}
              </TableCell>
              <TableCell className="text-sm">
                {c.unit ? (
                  <>
                    <Link href={`/customers/${c.unit.id}`} className="hover:underline">Unit {c.unit.unit}</Link>
                    <span className="text-muted-foreground"> · {c.unit.site_name}</span>
                  </>
                ) : <span className="text-muted-foreground">—</span>}
              </TableCell>
              {(onDone || onIgnore) && (
                <TableCell className="text-right whitespace-nowrap">
                  {onDone && <Button variant="outline" size="sm" className="h-7 mr-1" onClick={() => onDone(c)} title="Reached another way (a text, in person): take off this list">Done</Button>}
                  {onIgnore && !c.unit && <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onIgnore(c)} title="Not a customer: set aside every call from this number">Set aside</Button>}
                </TableCell>
              )}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
