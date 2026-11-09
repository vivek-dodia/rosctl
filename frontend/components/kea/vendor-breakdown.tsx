"use client"

import type { KeaLeaseChurn, KeaVendorBreakdown, KeaVendorClass } from "@/lib/api"
import { VENDOR_CLASS_HINT, VENDOR_CLASS_LABEL, vendorClassTone } from "@/components/kea/shared"
import { cn } from "@/lib/utils"

const CLASS_ORDER: KeaVendorClass[] = ["mikrotik", "known", "randomized", "unknown"]
// Solid fills for the stacked bar (Tailwind needs the literal class names)
const CLASS_BAR: Record<KeaVendorClass, string> = {
  mikrotik: "bg-blue-500",
  known: "bg-emerald-500",
  randomized: "bg-yellow-500",
  unknown: "bg-muted-foreground/40",
}

/** Active leases by vendor OUI, plus the vendor-class split and 24 h / 7 d churn. */
export function VendorBreakdown({ vendors, churn, onSelectClass, selectedClass }: {
  vendors: KeaVendorBreakdown
  churn: KeaLeaseChurn
  selectedClass?: KeaVendorClass | null
  onSelectClass?: (c: KeaVendorClass | null) => void
}) {
  const total = vendors.total
  const max = vendors.vendors.reduce((m, v) => Math.max(m, v.count), 0)

  return (
    <div className="bg-card rounded-lg border border-border">
      <div className="p-4 border-b border-border">
        <h3 className="text-sm font-medium">Who is on this pool</h3>
        <p className="text-xs text-muted-foreground">{total.toLocaleString()} active lease{total === 1 ? "" : "s"} classified by MAC vendor (IEEE OUI)</p>
      </div>

      <div className="p-4 space-y-4">
        {/* Class split as a stacked bar + clickable pills */}
        {total > 0 && (
          <div className="space-y-2">
            <div className="h-2 w-full rounded-full overflow-hidden flex bg-muted">
              {CLASS_ORDER.map((c) => {
                const n = vendors.classes[c] ?? 0
                if (!n) return null
                return (
                  <div
                    key={c}
                    className={cn("h-full", CLASS_BAR[c])}
                    style={{ width: `${(n / total) * 100}%` }}
                    title={`${VENDOR_CLASS_LABEL[c]}: ${n}`}
                  />
                )
              })}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CLASS_ORDER.map((c) => {
                const n = vendors.classes[c] ?? 0
                const selected = selectedClass === c
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={!onSelectClass || n === 0}
                    onClick={() => onSelectClass?.(selected ? null : c)}
                    title={VENDOR_CLASS_HINT[c]}
                    className={cn(
                      "text-xs px-2 py-1 rounded-md flex items-center gap-1.5 transition-colors",
                      vendorClassTone(c),
                      selected && "ring-1 ring-foreground/40",
                      n === 0 && "opacity-40",
                      onSelectClass && n > 0 && "hover:opacity-80 cursor-pointer",
                    )}
                  >
                    {VENDOR_CLASS_LABEL[c]}
                    <span className="tabular-nums font-medium">{n}</span>
                    <span className="opacity-70">{total ? Math.round((n / total) * 100) : 0}%</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Top vendors */}
        {vendors.vendors.length > 0 ? (
          <ul className="space-y-1.5">
            {vendors.vendors.map((v) => (
              <li key={`${v.vendor}-${v.vendor_class}`} className="text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate" title={v.vendor ?? undefined}>{v.vendor}</span>
                  <span className="tabular-nums text-muted-foreground shrink-0">{v.count} · {total ? ((v.count / total) * 100).toFixed(0) : 0}%</span>
                </div>
                <div className="h-1 mt-0.5 bg-muted rounded-full overflow-hidden">
                  <div
                    className={cn("h-full", v.vendor_class === "mikrotik" ? "bg-blue-500" : "bg-emerald-500")}
                    style={{ width: `${max ? (v.count / max) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No active leases with a recognisable vendor.</p>
        )}

        {/* Churn */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border">
          <ChurnCell label="New (24h)" value={churn.new_24h} hint="Active leases first seen in the last 24 hours" positive />
          <ChurnCell label="Gone (24h)" value={churn.gone_24h} hint="Leases that disappeared from Kea in the last 24 hours" />
          <ChurnCell label="New (7d)" value={churn.new_7d} hint="Active leases first seen in the last 7 days" positive />
          <ChurnCell label="Gone (7d)" value={churn.gone_7d} hint="Leases that disappeared from Kea in the last 7 days" />
        </div>
      </div>
    </div>
  )
}

function ChurnCell({ label, value, hint, positive }: { label: string; value: number; hint: string; positive?: boolean }) {
  return (
    <div className="rounded-md bg-secondary/60 px-3 py-2" title={hint}>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("text-base font-semibold tabular-nums", value > 0 && (positive ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"))}>
        {positive && value > 0 ? "+" : ""}{value}
      </p>
    </div>
  )
}
