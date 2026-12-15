"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { Phone } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Ticket } from "@/lib/api"
import { priorityClass, priorityLabel } from "@/lib/tickets"
import { cn } from "@/lib/utils"

/** Tickets as rows; `showUnit` is off on a unit's own page. */
export function TicketsTable({ tickets, showUnit = true }: { tickets: Ticket[]; showUnit?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="w-24">Ticket</TableHead>
          <TableHead>Title</TableHead>
          {showUnit && <TableHead>Unit</TableHead>}
          <TableHead>Assigned to</TableHead>
          <TableHead>Priority</TableHead>
          <TableHead>Opened</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {tickets.map((t) => {
          const opened = new Date(t.opened_at)
          return (
            <TableRow key={t.id} className={cn(t.done && "opacity-70")}>
              <TableCell className="text-sm tabular-nums whitespace-nowrap">
                <Link href={`/tickets/${t.id}`} className="font-medium hover:underline">{t.identifier}</Link>
              </TableCell>
              <TableCell className="max-w-md">
                <Link href={`/tickets/${t.id}`} className="text-sm hover:underline line-clamp-1">{t.title}</Link>
                {(t.contact_number_display || t.calls > 0) && (
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                    {t.calls > 0 && <><Phone className="h-3 w-3" />{t.calls} {t.calls === 1 ? "call" : "calls"}</>}
                    {t.calls > 0 && t.contact_number_display && " · "}
                    {t.contact_number_display}{t.contact_name && ` · ${t.contact_name}`}
                  </span>
                )}
              </TableCell>
              {showUnit && (
                <TableCell className="text-sm whitespace-nowrap">
                  {t.unit ? (
                    <>
                      <Link href={`/customers/${t.unit.id}`} className="font-medium hover:underline">Unit {t.unit.unit}</Link>
                      <span className="text-muted-foreground"> · {t.unit.site_name}</span>
                    </>
                  ) : <span className="text-muted-foreground">no unit</span>}
                </TableCell>
              )}
              <TableCell className="text-sm">{t.assignee?.username ?? <span className="text-muted-foreground">nobody</span>}</TableCell>
              <TableCell className={cn("text-sm", priorityClass(t.priority))}>{priorityLabel(t.priority)}</TableCell>
              <TableCell className="text-sm whitespace-nowrap text-muted-foreground" title={format(opened, "PPpp")}>{formatDistanceToNow(opened, { addSuffix: true })}</TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {t.done ? <span className="text-muted-foreground">Closed</span> : <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" />Open</span>}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
