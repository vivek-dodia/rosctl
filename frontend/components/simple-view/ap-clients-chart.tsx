"use client"

import { useEffect, useState } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Loader2 } from "lucide-react"
import { format, formatDistanceToNow } from "date-fns"
import { api, type KeaHistoryRange, type WifiHistoryPoint, type WifiHistoryResponse } from "@/lib/api"
import { loadRange, saveRange } from "@/components/kea/lease-history-chart"
import { cn } from "@/lib/utils"

const RANGES: { key: KeaHistoryRange; label: string }[] = [
  { key: "24h", label: "24h" }, { key: "7d", label: "7 days" }, { key: "30d", label: "30 days" }, { key: "90d", label: "90 days" },
]
const COLORS = { total: "hsl(221, 83%, 53%)", g2: "hsl(32, 95%, 50%)", g5: "hsl(142, 76%, 36%)", g6: "hsl(280, 70%, 55%)", weak: "hsl(0, 72%, 51%)" }

function tick(range: KeaHistoryRange) {
  return (v: string) => {
    const d = new Date(v)
    if (range === "24h") return format(d, "HH:mm")
    if (range === "7d") return format(d, "EEE HH:mm")
    return format(d, "MMM d")
  }
}

function ChartTooltip({ active, payload, range }: { active?: boolean; payload?: { payload: WifiHistoryPoint }[]; range: KeaHistoryRange }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  return (
    <div className="rounded-lg border border-border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md space-y-1">
      <div className="font-medium">{format(new Date(p.t), range === "24h" ? "MMM d, HH:mm" : "MMM d, yyyy HH:mm")}</div>
      <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.total }} />Connected <span className="ml-auto tabular-nums font-medium">{p.clients}</span></div>
      {p.clients_2g != null && <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g2 }} />2.4 GHz <span className="ml-auto tabular-nums">{p.clients_2g}</span></div>}
      {p.clients_5g != null && <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g5 }} />5 GHz <span className="ml-auto tabular-nums">{p.clients_5g}</span></div>}
      {p.clients_6g != null && p.clients_6g > 0 && <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g6 }} />6 GHz <span className="ml-auto tabular-nums">{p.clients_6g}</span></div>}
      {p.clients_weak != null && p.clients_weak > 0 && <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.weak }} />Weak signal <span className="ml-auto tabular-nums">{p.clients_weak}</span></div>}
      {p.signal_avg != null && <div className="text-muted-foreground">average signal {p.signal_avg} dBm</div>}
      {p.authorized !== p.clients && <div className="text-muted-foreground">{p.authorized} authorized</div>}
    </div>
  )
}

/** Connected clients over time for one access point, from the WiFi collector's 5-minute samples. */
export function ApClientsChart({ deviceId }: { deviceId: number }) {
  const [range, setRange] = useState<KeaHistoryRange>("24h")
  const [data, setData] = useState<WifiHistoryResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setRange(loadRange()) }, [])
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    api.getWifiHistory(deviceId, range)
      .then((r) => { if (!cancelled) { setData(r); setError(null) } })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load history") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [deviceId, range])

  const points = data?.points ?? []
  const peak = points.reduce((m, p) => Math.max(m, p.clients), 0)
  const has6g = points.some((p) => (p.clients_6g ?? 0) > 0)
  // Signal data exists only for samples taken after the collector started recording it
  const hasWeak = points.some((p) => (p.clients_weak ?? 0) > 0)
  const peakWeak = points.reduce((m, p) => Math.max(m, p.clients_weak ?? 0), 0)

  return (
    <div className="bg-card rounded-lg border border-border">
      <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-medium">Connected devices over time</h3>
          <p className="text-xs text-muted-foreground">
            {data?.first_sample_at ? `Collecting since ${formatDistanceToNow(new Date(data.first_sample_at), { addSuffix: true })}` : "No history yet"}
            {points.length > 0 ? ` · peak ${peak}` : ""}
            {hasWeak ? ` · up to ${peakWeak} with weak signal` : ""}
          </p>
        </div>
        <div className="flex items-center bg-secondary rounded-lg p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => { setRange(r.key); saveRange(r.key) }}
              className={cn("px-2.5 py-1 text-xs rounded-md transition-colors", range === r.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[220px] w-full p-2">
        {loading && !data ? (
          <div className="h-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-sm text-destructive">{error}</div>
        ) : points.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-sm text-muted-foreground text-center px-6">
            <p>No samples in this range yet.</p>
            <p className="text-xs mt-1">The WiFi collector records this AP&apos;s client count every few minutes while it is online.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="apClientsFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.total} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={COLORS.total} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="t" tickFormatter={tick(range)} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={32} />
              <YAxis allowDecimals={false} domain={[0, Math.max(5, Math.ceil(peak * 1.2))]} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} width={56} />
              <Tooltip content={<ChartTooltip range={range} />} cursor={{ stroke: "var(--border)" }} />
              <Area type="monotone" dataKey="clients" stroke={COLORS.total} strokeWidth={2} fill="url(#apClientsFill)" isAnimationActive={false} />
              <Area type="monotone" dataKey="clients_2g" stroke={COLORS.g2} strokeWidth={1} fill="none" isAnimationActive={false} />
              <Area type="monotone" dataKey="clients_5g" stroke={COLORS.g5} strokeWidth={1} fill="none" isAnimationActive={false} />
              {has6g && <Area type="monotone" dataKey="clients_6g" stroke={COLORS.g6} strokeWidth={1} fill="none" isAnimationActive={false} />}
              {hasWeak && <Area type="monotone" dataKey="clients_weak" stroke={COLORS.weak} strokeWidth={1} strokeDasharray="4 3" fill="none" connectNulls isAnimationActive={false} />}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="px-4 pb-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.total }} />Connected</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g2 }} />2.4 GHz</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g5 }} />5 GHz</span>
        {has6g && <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.g6 }} />6 GHz</span>}
        {hasWeak && <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.weak }} />Weak signal</span>}
      </div>
    </div>
  )
}
