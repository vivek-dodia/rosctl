"use client"

import { useEffect, useState } from "react"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Loader2 } from "lucide-react"
import { format } from "date-fns"
import { api, type UplinkTrafficPoint, type UplinkTrafficResponse } from "@/lib/api"
import { formatBps } from "@/lib/router-view"
import {
  TRAFFIC_RANGES, loadTrafficRange, saveTrafficRange, trafficCeiling, trafficSubtitle, type TrafficRange,
} from "@/lib/uplink-traffic"
import { cn } from "@/lib/utils"

const COLORS = { down: "hsl(221, 83%, 53%)", up: "hsl(142, 71%, 40%)" }

function tick(range: TrafficRange) {
  return (v: string) => {
    const d = new Date(v)
    if (range === "24h") return format(d, "HH:mm")
    if (range === "7d") return format(d, "EEE HH:mm")
    return format(d, "MMM d")
  }
}

function ChartTooltip({ active, payload, range }: { active?: boolean; payload?: { payload: UplinkTrafficPoint }[]; range: TrafficRange }) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const averaged = range !== "24h"
  return (
    <div className="rounded-lg border border-border bg-popover text-popover-foreground px-3 py-2 text-xs shadow-md space-y-1">
      <div className="font-medium">{format(new Date(p.t), "MMM d, HH:mm")}</div>
      <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.down }} />Down <span className="ml-auto pl-4 tabular-nums font-medium">{formatBps(p.rx_bps)}</span></div>
      <div className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.up }} />Up <span className="ml-auto pl-4 tabular-nums font-medium">{formatBps(p.tx_bps)}</span></div>
      {averaged && <div className="text-muted-foreground">peak {formatBps(p.rx_peak_bps)} down, {formatBps(p.tx_peak_bps)} up</div>}
    </div>
  )
}

export interface UplinkTrafficChartViewProps {
  title: string
  range: TrafficRange
  onRange: (range: TrafficRange) => void
  data: UplinkTrafficResponse | null
  loading: boolean
  error: string | null
}

export function UplinkTrafficChartView({ title, range, onRange, data, loading, error }: UplinkTrafficChartViewProps) {
  const points = data?.points ?? []
  return (
    <div className="bg-card rounded-lg border border-border">
      <div className="p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="text-sm font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">{trafficSubtitle(data)}</p>
        </div>
        <div className="flex items-center bg-secondary rounded-lg p-0.5">
          {TRAFFIC_RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => onRange(r.key)}
              className={cn("px-2.5 py-1 text-xs rounded-md transition-colors", range === r.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <div className="h-[200px] w-full p-2">
        {loading && !data ? (
          <div className="h-full flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <div className="h-full flex items-center justify-center text-sm text-destructive">{error}</div>
        ) : points.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-sm text-muted-foreground text-center px-6">
            <p>{data?.first_sample_at ? "No traffic samples in this range yet." : "No traffic history yet."}</p>
            <p className="text-xs mt-1">The uplink is sampled every few minutes while the device is online. The first points appear after two samples.</p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={points} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="uplinkDownFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.down} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={COLORS.down} stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="uplinkUpFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.up} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={COLORS.up} stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="t" tickFormatter={tick(range)} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={32} />
              <YAxis domain={[0, trafficCeiling(points)]} tickFormatter={(v: number) => formatBps(v)} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} tickLine={false} axisLine={false} width={64} />
              <Tooltip content={<ChartTooltip range={range} />} cursor={{ stroke: "var(--border)" }} />
              <Area type="monotone" dataKey="rx_bps" stroke={COLORS.down} strokeWidth={2} fill="url(#uplinkDownFill)" isAnimationActive={false} />
              <Area type="monotone" dataKey="tx_bps" stroke={COLORS.up} strokeWidth={2} fill="url(#uplinkUpFill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="px-4 pb-3 flex items-center gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.down }} />Down</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COLORS.up }} />Up</span>
      </div>
    </div>
  )
}

/** Download and upload rate of a switch's or router's uplink over time, from the uplink traffic collector. */
export function UplinkTrafficChart({ deviceId, title = "Uplink traffic" }: { deviceId: number; title?: string }) {
  const [range, setRange] = useState<TrafficRange>("24h")
  const [data, setData] = useState<UplinkTrafficResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { setRange(loadTrafficRange()) }, [])
  useEffect(() => {
    let cancelled = false
    const load = () => {
      api.getUplinkTraffic(deviceId, range)
        .then((r) => { if (!cancelled) { setData(r); setError(null) } })
        .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load traffic history") })
        .finally(() => { if (!cancelled) setLoading(false) })
    }
    setLoading(true)
    load()
    const timer = setInterval(load, 5 * 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [deviceId, range])

  return (
    <UplinkTrafficChartView
      title={title} range={range} data={data} loading={loading} error={error}
      onRange={(r) => { setRange(r); saveTrafficRange(r) }}
    />
  )
}
