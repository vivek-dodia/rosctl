"use client"

import type { KeaMisplacedReason, KeaPrefix, KeaVendorClass } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Shared bits for the Kea DHCP pages (list, prefix detail, site detail). */

export function utilizationTone(pct: number): string {
  if (pct >= 90) return "bg-red-500"
  if (pct >= 70) return "bg-yellow-500"
  return "bg-emerald-500"
}

/** "000007.055.vlanCX (1055)" → "055"; falls back to "Facility 055" in the description */
export function facilityOf(p: Pick<KeaPrefix, "vlan" | "description">): string | null {
  const fromVlan = p.vlan?.match(/^\d+\.(\d+)\./)
  if (fromVlan) return fromVlan[1]
  const fromDesc = p.description?.match(/Facility\s+(\d+)/i)
  return fromDesc ? fromDesc[1] : null
}

export const VENDOR_CLASS_LABEL: Record<KeaVendorClass, string> = {
  mikrotik: "MikroTik",
  known: "Known vendor",
  randomized: "Randomized MAC",
  unknown: "Unknown OUI",
}

export const VENDOR_CLASS_HINT: Record<KeaVendorClass, string> = {
  mikrotik: "MikroTik / RouterBOARD OUI — on a CGNAT pool, almost certainly a CPE",
  known: "IEEE-registered vendor (phones, laptops, TVs, …)",
  randomized: "Locally administered address: phone/laptop privacy MAC. The vendor cannot be known",
  unknown: "Globally unique MAC that is not in the OUI database",
}

export const MISPLACED_LABEL: Record<KeaMisplacedReason, string> = {
  adopted_device: "rosctl device in customer pool",
  netbox_device: "NetBox device in customer pool",
  ap_hostname: "AP hostname in customer pool",
}

export const MISPLACED_HINT: Record<KeaMisplacedReason, string> = {
  adopted_device: "This MAC belongs to a device managed by rosctl, but its lease is inside a customer CGNAT pool — it is probably on the wrong VLAN",
  netbox_device: "This MAC belongs to a device documented in NetBox (on the enrollment page), but its lease is inside a customer CGNAT pool",
  ap_hostname: "The hostname looks like an access point, but the lease is inside a customer CGNAT pool — likely misprovisioned",
}

export function vendorClassTone(c: KeaVendorClass): string {
  switch (c) {
    case "mikrotik": return "bg-blue-500/15 text-blue-600 dark:text-blue-400"
    case "known": return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
    case "randomized": return "bg-yellow-500/15 text-yellow-700 dark:text-yellow-400"
    default: return "bg-muted text-muted-foreground"
  }
}

export function VendorClassBadge({ vendorClass }: { vendorClass: KeaVendorClass }) {
  return (
    <span
      className={cn("text-[11px] px-1.5 py-0.5 rounded font-medium whitespace-nowrap", vendorClassTone(vendorClass))}
      title={VENDOR_CLASS_HINT[vendorClass]}
    >
      {VENDOR_CLASS_LABEL[vendorClass]}
    </span>
  )
}

export function UtilizationBar({ pct, title }: { pct: number; title?: string }) {
  return (
    <div className="flex items-center gap-2 min-w-[140px]" title={title}>
      <div className="h-1.5 flex-1 bg-muted rounded-full overflow-hidden">
        <div className={cn("h-full transition-all", utilizationTone(pct))} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <span className="text-xs tabular-nums text-muted-foreground w-12 text-right">{pct.toFixed(1)}%</span>
    </div>
  )
}

export function Tile({ icon: Icon, label, value, sub, title }: {
  icon: React.ElementType; label: string; value: string; sub?: string; title?: string
}) {
  return (
    <div className="bg-card rounded-lg border border-border p-4" title={title}>
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-lg bg-muted">
          <Icon className="h-5 w-5 text-foreground" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold">{value}</p>
          {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
        </div>
      </div>
    </div>
  )
}

/** Tooltip text explaining how a prefix's utilization was computed */
export function utilizationTitle(p: KeaPrefix): string {
  const parts: string[] = []
  if (p.pool_size != null) {
    parts.push(`${p.active_leases} active ÷ ${p.pool_size} pool addresses (Kea subnet ${p.kea_subnet_id})`)
    parts.push(`${p.prefix_utilization.toFixed(1)}% of the ${p.total_addresses}-host prefix`)
  } else {
    parts.push(`${p.active_leases} active ÷ ${p.total_addresses} usable hosts — no Kea subnet for this prefix`)
  }
  if (p.assigned_addresses != null && p.assigned_addresses !== p.active_leases) {
    parts.push(`Kea reports ${p.assigned_addresses} assigned in its subnet`)
  }
  if (p.declined_addresses) parts.push(`${p.declined_addresses} declined`)
  return parts.join("\n")
}
