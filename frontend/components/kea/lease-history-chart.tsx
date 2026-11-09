"use client"

import { useEffect, useState } from "react"
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Loader2 } from "lucide-react"
import { format, formatDistanceToNow } from "date-fns"
import type { KeaHistoryRange, KeaHistoryResponse } from "@/lib/api"
import { cn } from "@/lib/utils"

const RANGES: { key: KeaHistoryRange; label: string }[] = [
  { key: "24h", label: "24h" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
]
const RANGE_STORAGE_KEY = "rosctl_kea_history_range"
const ACTIVE_COLOR = "hsl(221, 83%, 53%)"
const MIKROTIK_COLOR = "hsl(142, 76%, 36%)"

export function loadRange(): KeaHistoryRange {
  try {
    const saved = localStorage.getItem(RANGE_STORAGE_KEY)
    if (saved && RANGES.some((r) => r.key === saved)) return saved as KeaHistoryRange
  } catch { /* ignore */ }
  return "24h"
}

export function saveRange(range: KeaHistoryRange): void {
  try { localStorage.setItem(RANGE_STORAGE_KEY, range) } catch { /* ignore */ }
}

function tickFormatter(range: KeaHistoryRange) {
  return (value: string) => {
    const d = new Date(value)
    if (range === "24h") return format(d, "HH:mm")
    if (range === "7d") return format(d, "EEE HH:mm")
    return format(d, "MMM d")
  }
}

interface ChartPoint {
  t: string
  active: number
  mikrotik: number
  assigned: number | null
  pool_size: number | null
}

function ChartTooltip({ active, payload, range }: { active?: boolean; payload?: { payload: ChartPoint }[]; range: KeaHistoryRange }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const d = new Date(p.t)
  return (
    <div className="rounded-lg border border-border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md space-y-1">
      <div className="font-medium">{format(d, range === "24h" ? "MMM d, HH:mm" : "MMM d, yyyy HH:mm")}</div>
      <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: ACTIVE_COLOR }} />Active leases <span className="ml-auto tabular-nums font-medium">{p.active}</span></div>
      <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: MIKROTIK_COLOR }} />MikroTik <span className="ml-auto tabular-nums font-medium">{p.mikrotik}</span></div>
      {p.pool_size != null && (
        <div className="text-muted-foreground">Pool {p.pool_size} · {p.pool_size > 0 ? ((p.active / p.pool_size) * 100).toFixed(1) : "0.0"}%</div>
      )}
      {p.assigned != null && p.assigned !== p.active && (
        <div className="text-muted-foreground">Kea assigned counter: {p.assigned}</div>
      )}
    </div>
  )
}

/**
 * Active leases over time for a prefix or a site. One sample is recorded per Kea sync, so the
 * graph fills in from the day the integration was enabled — Kea has no lease history to backfill.
 */
export function LeaseHistoryChart({ title, load, syncIntervalMinutes }: {
  title?: string
  load: (range: KeaHistoryRange) => Promise<KeaHistoryResponse>
  syncIntervalMinutes?: number
}) {
  const [range, setRange] = useState<KeaHistoryRange>("24h")
  const [data, setData] = useState<KeaHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setRange(loadRange()) }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    load(range)
      .then((r) => { if (!cancelled) setData(r) })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load history") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [load, range])

  const changeRange = (r: KeaHistoryRange) => {
    setRange(r)
    saveRange(r)
  }

  const points = data?.points ?? []
  const pool = points.reduce<number | null>((acc, p) => (p.pool_size != null ? Math.max(acc ?? 0, p.pool_size) : acc), null)
  const peak = points.reduce((m, p) => Math.max(m, p.active), 0)
  const yMax = Math.max(pool ?? 0, Math.ceil(peak * 1.1), 10)

  return (
    <div className="bg-card rounded-lg border border-border">
      <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-medium">{title ?? "Active leases over time"}</h3>
          <p className="text-xs text-muted-foreground">
            {data?.first_sample_at
              ? `Collecting since ${formatDistanceToNow(new Date(data.first_sample_at), { addSuffix: true })}`
              : "No history yet"}
            {syncIntervalMinutes ? ` · one sample every ${syncIntervalMinutes} min` : ""}
            {data && points.length > 0 ? ` · peak ${peak}` : ""}
          </p>
        </div>
        <div className="flex items-center bg-secondary rounded-lg p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => changeRange(r.key)}
              className={cn(
                "px-2.5 py-1 text-xs rounded-md transition-colors",
                range === r.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[260px] w-full p-2">
        {loading && !data ? (
          <div className="h-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-sm text-destructive">{error}</div>
        ) : points.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-sm text-muted-foreground text-center px-6">
            <p>No samples in this range yet.</p>
            <p className="text-xs mt-1">History starts with the first Kea sync after the integration is enabled; Kea itself keeps no lease history to backfill.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="keaActiveFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={ACTIVE_COLOR} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={ACTIVE_COLOR} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis
                dataKey="t"
                tickFormatter={tickFormatter(range)}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                minTickGap={32}
              />
              <YAxis
                domain={[0, yMax]}
                allowDecimals={false}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip content={<ChartTooltip range={range} />} cursor={{ stroke: "var(--border)" }} />
              {pool != null && (
                <ReferenceLine
                  y={pool}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 4"
                  label={{ value: `pool ${pool}`, position: "insideTopRight", fill: "var(--muted-foreground)", fontSize: 11 }}
                />
              )}
              <Area type="monotone" dataKey="active" stroke={ACTIVE_COLOR} strokeWidth={2} fill="url(#keaActiveFill)" isAnimationActive={false} />
              <Line type="monotone" dataKey="mikrotik" stroke={MIKROTIK_COLOR} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="px-4 pb-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: ACTIVE_COLOR }} />Active leases</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: MIKROTIK_COLOR }} />MikroTik (likely CPEs)</span>
        {pool != null && <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t border-dashed border-muted-foreground" />Pool size</span>}
      </div>
    </div>
  )
}
