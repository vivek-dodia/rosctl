"use client"

import { formatDistanceToNow } from "date-fns"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { MissingProperty } from "@/lib/api"

/**
 * Properties agents name in call notes that have no units in rosctl, busiest first: adding a
 * property's units in NetBox turns its waiting calls into one-click suggestions.
 */
export function MissingUnitsTable({ properties, onProperty }: { properties: MissingProperty[]; onProperty?: (property: string) => void }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Property in notes</TableHead>
          <TableHead className="text-right">Waiting calls</TableHead>
          <TableHead className="text-right">Callers</TableHead>
          <TableHead className="text-right">Accounts</TableHead>
          <TableHead>Last call</TableHead>
          <TableHead>Accounts named, for example</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {properties.map((p) => (
          <TableRow key={p.property}>
            <TableCell className="text-sm font-medium">
              {onProperty ? <button onClick={() => onProperty(p.property)} className="hover:underline" title="Show the callers whose notes name this property">{p.property}</button> : p.property}
            </TableCell>
            <TableCell className="text-sm tabular-nums text-right">{p.calls.toLocaleString()}</TableCell>
            <TableCell className="text-sm tabular-nums text-right">{p.numbers.toLocaleString()}</TableCell>
            <TableCell className="text-sm tabular-nums text-right">{p.accounts.toLocaleString()}</TableCell>
            <TableCell className="text-sm whitespace-nowrap">{formatDistanceToNow(new Date(p.last_call_at), { addSuffix: true })}</TableCell>
            <TableCell><code className="text-xs text-muted-foreground">{p.examples.join(", ")}</code></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
