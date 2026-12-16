"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { PropertyCalls } from "@/lib/api"

/**
 * Calls per property, busiest first: where the support load comes from, and which property
 * is having an unusual day.
 */
export function PropertyCallsTable({ properties, onProperty }: { properties: PropertyCalls[]; onProperty?: (property: PropertyCalls) => void }) {
  const most = Math.max(1, ...properties.map((p) => p.calls))
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Property</TableHead>
          <TableHead className="w-[28%]">Calls</TableHead>
          <TableHead className="text-right">Callers</TableHead>
          <TableHead className="text-right">Not answered</TableHead>
          <TableHead className="text-right">Last 24 hours</TableHead>
          <TableHead>Last call</TableHead>
          <TableHead>Network</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {properties.map((p) => {
          const last = new Date(p.last_call_at)
          return (
            <TableRow key={`${p.site_id ?? "note"}-${p.name}`}>
              <TableCell className="text-sm">
                {onProperty ? (
                  <button onClick={() => onProperty(p)} className="font-medium hover:underline text-left" title="Show these calls">{p.name}</button>
                ) : <span className="font-medium">{p.name}</span>}
                {p.site_id === null ? (
                  <span className="block text-xs text-muted-foreground" title="Agents name this property in their notes, but rosctl has no units for it">from notes · no units yet</span>
                ) : (
                  <Link href={`/customers?site=${p.site_id}`} className="block text-xs text-muted-foreground hover:text-foreground hover:underline">units</Link>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular-nums w-10 text-right">{p.calls.toLocaleString()}</span>
                  <div className="h-1.5 flex-1 rounded-full bg-muted overflow-hidden" aria-hidden>
                    <div className="h-full rounded-full bg-foreground/60" style={{ width: `${Math.max(2, Math.round((p.calls / most) * 100))}%` }} />
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-sm tabular-nums text-right">{p.numbers.toLocaleString()}</TableCell>
              <TableCell className="text-sm tabular-nums text-right">{p.missed ? p.missed.toLocaleString() : <span className="text-muted-foreground">0</span>}</TableCell>
              <TableCell className="text-sm tabular-nums text-right whitespace-nowrap">
                {p.busy && <span className="mr-2 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-500 px-2 py-0.5 text-xs font-medium" title="Well above this property's usual day">busy</span>}
                {p.last_day ? p.last_day.toLocaleString() : <span className="text-muted-foreground">0</span>}
              </TableCell>
              <TableCell className="text-sm whitespace-nowrap" title={format(last, "PPpp")}>{formatDistanceToNow(last, { addSuffix: true })}</TableCell>
              <TableCell className="text-sm whitespace-nowrap">
                {p.site_id === null || p.devices === 0 ? (
                  <span className="text-muted-foreground" title="No devices of this property are in rosctl">—</span>
                ) : p.devices_offline > 0 ? (
                  <Link href={`/sites/${p.site_id}`} className="text-destructive hover:underline" title="Devices of this site that are offline now">
                    {p.devices_offline} of {p.devices} offline
                  </Link>
                ) : (
                  <Link href={`/sites/${p.site_id}`} className="text-muted-foreground hover:text-foreground hover:underline">all {p.devices} online</Link>
                )}
              </TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
