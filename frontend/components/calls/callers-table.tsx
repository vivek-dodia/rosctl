"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Caller } from "@/lib/api"

/**
 * The numbers that still need a unit, one row each. Assigning or setting aside a row deals with
 * every waiting call from that number.
 */
export function CallersTable({ callers, onAssign, onConfirm, onIgnore, onNumber }: {
  callers: Caller[]
  onAssign?: (caller: Caller) => void
  onConfirm?: (caller: Caller) => void
  onIgnore?: (caller: Caller) => void
  onNumber?: (number: string) => void
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Number</TableHead>
          <TableHead className="text-right">Calls</TableHead>
          <TableHead>Last call</TableHead>
          <TableHead>Latest note</TableHead>
          <TableHead>Unit</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {callers.map((c) => {
          const last = new Date(c.last_call_at)
          const only = c.candidates.length === 1 ? c.candidates[0] : null
          return (
            <TableRow key={c.contact_number}>
              <TableCell className="text-sm tabular-nums whitespace-nowrap">
                {onNumber ? (
                  <button onClick={() => onNumber(c.contact_number)} className="hover:underline" title="Show this number's calls">{c.contact_number_display ?? c.contact_number}</button>
                ) : (c.contact_number_display ?? c.contact_number)}
                {c.contact_name && <span className="block text-xs text-muted-foreground">{c.contact_name}</span>}
              </TableCell>
              <TableCell className="text-sm tabular-nums text-right whitespace-nowrap">
                {c.calls}
                <span className="block text-xs text-muted-foreground">{c.incoming} incoming</span>
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap" title={format(last, "PPpp")}>{formatDistanceToNow(last, { addSuffix: true })}</TableCell>
              <TableCell className="text-sm text-muted-foreground max-w-[380px]">
                {c.last_note ? <span className="line-clamp-2" title={c.last_note}>{c.last_note}</span> : "—"}
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-between gap-2">
                  {only ? (
                    <span className="text-sm" title={only.reason === "note" ? "An agent's note names this unit" : "This number is recorded at this unit"}>
                      <span className="text-muted-foreground">Suggested: </span>
                      <Link href={`/customers/${only.id}`} className="hover:underline">Unit {only.unit}</Link>
                      <span className="text-muted-foreground"> · {only.site_name}</span>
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
                    {onConfirm && only && <Button size="sm" className="h-7" onClick={() => onConfirm(c)}>Confirm</Button>}
                    {onAssign && (
                      <Button variant={only ? "ghost" : "outline"} size="sm" className="h-7" onClick={() => onAssign(c)}>{only ? "Other" : "Assign"}</Button>
                    )}
                    {onIgnore && (
                      <Button variant="ghost" size="sm" className="h-7 text-muted-foreground" onClick={() => onIgnore(c)} title="Not a customer: set aside every call from this number">Set aside</Button>
                    )}
                  </span>
                </div>
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
