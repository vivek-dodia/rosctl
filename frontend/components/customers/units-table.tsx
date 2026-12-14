"use client"

import Link from "next/link"
import { format, formatDistanceToNow } from "date-fns"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import type { Unit } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Units as rows: unit, where it is, and who is known there. Used by the Customers page and the site page. */
export function UnitsTable({ units, showSite = true }: { units: Unit[]; showSite?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead>Unit</TableHead>
          {showSite && <TableHead>Site</TableHead>}
          <TableHead>Building</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead>Last call</TableHead>
          <TableHead>NetBox name</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {units.map((u) => (
          <TableRow key={u.id} className={cn(u.removed && "opacity-60")}>
            <TableCell>
              <Link href={`/customers/${u.id}`} className="text-sm font-medium hover:underline">Unit {u.unit}</Link>
              {u.removed && <span className="ml-2 text-[11px] text-muted-foreground">removed from NetBox</span>}
            </TableCell>
            {showSite && (
              <TableCell><Link href={`/sites/${u.site_id}`} className="text-sm hover:underline">{u.site_name}</Link></TableCell>
            )}
            <TableCell className="text-sm text-muted-foreground max-w-[260px]">
              <span className="tabular-nums text-foreground">{u.building_code || "—"}</span>
              {u.building_name && <span className="ml-2 truncate">{u.building_name}</span>}
            </TableCell>
            <TableCell className="text-sm">
              {u.contact_count > 0 ? (
                <>
                  {u.contact_name || <span className="text-muted-foreground">no name</span>}
                  {u.contact_count > 1 && <span className="ml-1.5 text-xs text-muted-foreground">+{u.contact_count - 1}</span>}
                </>
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
            <TableCell className="text-sm tabular-nums whitespace-nowrap">{u.contact_phone || <span className="text-muted-foreground">—</span>}</TableCell>
            <TableCell className="text-sm whitespace-nowrap">
              {u.last_call_at ? (
                <span title={`${format(new Date(u.last_call_at), "PPpp")} · ${u.call_count} ${u.call_count === 1 ? "call" : "calls"}`}>
                  {formatDistanceToNow(new Date(u.last_call_at), { addSuffix: true })}
                  <span className="ml-1.5 text-xs text-muted-foreground tabular-nums">{u.call_count}</span>
                </span>
              ) : <span className="text-muted-foreground">—</span>}
            </TableCell>
            <TableCell><code className="text-xs text-muted-foreground">{u.name}</code></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}
