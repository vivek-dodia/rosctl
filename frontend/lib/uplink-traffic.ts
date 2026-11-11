import type { UplinkTrafficResponse } from "@/lib/api"
import { formatBytes } from "@/lib/lte-health"
import { formatBps } from "@/lib/router-view"

export type TrafficRange = "24h" | "7d" | "30d"

export const TRAFFIC_RANGES: { key: TrafficRange; label: string }[] = [
  { key: "24h", label: "24h" }, { key: "7d", label: "7 days" }, { key: "30d", label: "30 days" },
]

const RANGE_KEY = "rosctl:uplink-traffic-range"

export function loadTrafficRange(): TrafficRange {
  try {
    const stored = window.localStorage.getItem(RANGE_KEY)
    if (stored === "24h" || stored === "7d" || stored === "30d") return stored
  } catch { /* storage unavailable */ }
  return "24h"
}

export function saveTrafficRange(range: TrafficRange) {
  try { window.localStorage.setItem(RANGE_KEY, range) } catch { /* storage unavailable */ }
}

/** "sfp-sfpplus1 · 1.2 TB down, 310 GB up · peak 2.1 Gbps down" */
export function trafficSubtitle(data: UplinkTrafficResponse | null): string {
  if (!data || !data.first_sample_at) return "No history yet"
  const parts: string[] = []
  if (data.interface) parts.push(data.interface)
  if (data.points.length > 0) {
    parts.push(`${formatBytes(data.rx_bytes)} down, ${formatBytes(data.tx_bytes)} up`)
    if (data.rx_peak_bps !== null) parts.push(`peak ${formatBps(data.rx_peak_bps)} down`)
  }
  return parts.join(" · ") || "No history yet"
}

/** Y-axis ceiling: the highest average in view with headroom, never flat at zero. */
export function trafficCeiling(points: { rx_bps: number; tx_bps: number }[]): number {
  const peak = points.reduce((m, p) => Math.max(m, p.rx_bps, p.tx_bps), 0)
  return Math.max(1_000_000, Math.ceil(peak * 1.15))
}
