/**
 * WiFi health for one access point, derived from its live registration table.
 *
 * Everything here is a pure function of the client list, so the AP page can recompute it on
 * every refresh and the rules can be unit tested without a device.
 */
import type { WifiClient } from "@/lib/api"

export type SignalQuality = "excellent" | "good" | "fair" | "weak"
export type BandKey = "2g" | "5g" | "6g"

/** Lower bound (dBm) of each quality; below `fair` is weak. Matches the collector's -75 weak threshold. */
export const SIGNAL_THRESHOLDS = { excellent: -55, good: -67, fair: -75 } as const

/** A weak client that has stayed this long is "stuck" to the AP rather than passing through. */
export const STICKY_MIN_SECONDS = 10 * 60

export const QUALITY_ORDER: SignalQuality[] = ["excellent", "good", "fair", "weak"]
export const QUALITY_LABEL: Record<SignalQuality, string> = {
  excellent: "Excellent", good: "Good", fair: "Fair", weak: "Weak",
}
export const BAND_LABEL: Record<BandKey, string> = { "2g": "2.4 GHz", "5g": "5 GHz", "6g": "6 GHz" }

export function signalQuality(signal: number | null | undefined): SignalQuality | null {
  if (signal === null || signal === undefined || signal >= 0) return null
  if (signal >= SIGNAL_THRESHOLDS.excellent) return "excellent"
  if (signal >= SIGNAL_THRESHOLDS.good) return "good"
  if (signal >= SIGNAL_THRESHOLDS.fair) return "fair"
  return "weak"
}

/** "5ghz-ax" -> "5g". Unknown or missing bands return null. */
export function bandKey(band: string | null | undefined): BandKey | null {
  const b = (band ?? "").toLowerCase()
  if (b.startsWith("2")) return "2g"
  if (b.startsWith("5")) return "5g"
  if (b.startsWith("6")) return "6g"
  return null
}

/** RouterOS durations ("1w2d3h4m5s", "45s", "3h12m") in seconds; null when unparseable. */
export function parseUptimeSeconds(uptime: string | null | undefined): number | null {
  if (!uptime) return null
  const units: Record<string, number> = { w: 604800, d: 86400, h: 3600, m: 60, s: 1 }
  let total = 0
  let matched = false
  let rest = uptime.trim()
  const part = /^(\d+)(ms|[wdhms])/
  while (rest.length > 0) {
    const m = part.exec(rest)
    if (!m) return null
    if (m[2] !== "ms") total += Number(m[1]) * units[m[2]]
    matched = true
    rest = rest.slice(m[0].length)
  }
  return matched ? total : null
}

export type ClientIssue = "sticky" | "weak"

export interface FlaggedClient {
  client: WifiClient
  issue: ClientIssue
  /** One short sentence saying why the client is listed and what usually fixes it */
  reason: string
}

export interface BandHealth {
  band: BandKey
  clients: number
  /** Mean signal of the clients that report one, rounded; null when none do */
  avgSignal: number | null
  weak: number
}

export type HealthVerdict = "good" | "fair" | "poor" | "idle" | "unknown"

export interface WifiHealth {
  total: number
  /** Clients that report a usable signal */
  measured: number
  counts: Record<SignalQuality, number>
  avgSignal: number | null
  bands: BandHealth[]
  /** Share of measured clients on 5/6 GHz, 0..1; null with no banded clients */
  highBandShare: number | null
  flagged: FlaggedClient[]
  verdict: HealthVerdict
  /** Plain-language reading of the verdict */
  summary: string
}

function mean(values: number[]): number | null {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null
}

export function summarizeWifiHealth(clients: WifiClient[]): WifiHealth {
  const counts: Record<SignalQuality, number> = { excellent: 0, good: 0, fair: 0, weak: 0 }
  const signals: number[] = []
  const perBand = new Map<BandKey, { clients: number; signals: number[]; weak: number }>()
  const flagged: FlaggedClient[] = []

  for (const client of clients) {
    const quality = signalQuality(client.signal)
    const band = bandKey(client.band)
    if (band) {
      const entry = perBand.get(band) ?? { clients: 0, signals: [], weak: 0 }
      entry.clients += 1
      if (quality) entry.signals.push(client.signal as number)
      if (quality === "weak") entry.weak += 1
      perBand.set(band, entry)
    }
    if (!quality) continue
    counts[quality] += 1
    signals.push(client.signal as number)

    if (quality === "weak") {
      const seconds = parseUptimeSeconds(client.uptime)
      if (seconds !== null && seconds >= STICKY_MIN_SECONDS) {
        flagged.push({
          client, issue: "sticky",
          reason: "Weak signal for over 10 minutes: too far from this AP, or holding on instead of roaming to a closer one",
        })
      } else {
        flagged.push({ client, issue: "weak", reason: "Weak signal: at the edge of this AP's coverage" })
      }
    }
  }
  // Worst first; sticky clients before passing ones at the same level
  flagged.sort((a, b) => (a.client.signal ?? 0) - (b.client.signal ?? 0) || (a.issue === "sticky" ? -1 : 1))

  const bands: BandHealth[] = (["2g", "5g", "6g"] as BandKey[])
    .filter((b) => perBand.has(b))
    .map((b) => {
      const e = perBand.get(b)!
      return { band: b, clients: e.clients, avgSignal: mean(e.signals), weak: e.weak }
    })
  const banded = bands.reduce((n, b) => n + b.clients, 0)
  const high = bands.filter((b) => b.band !== "2g").reduce((n, b) => n + b.clients, 0)

  const measured = signals.length
  const weakShare = measured ? counts.weak / measured : 0
  let verdict: HealthVerdict
  let summary: string
  if (clients.length === 0) {
    verdict = "idle"
    summary = "No devices connected"
  } else if (measured === 0) {
    verdict = "unknown"
    summary = "Connected devices are not reporting signal strength"
  } else if (weakShare >= 0.3) {
    verdict = "poor"
    summary = `${counts.weak} of ${measured} devices have a weak signal`
  } else if (counts.weak > 0 || (counts.fair / measured) >= 0.5) {
    verdict = "fair"
    summary = counts.weak > 0
      ? `${counts.weak} of ${measured} devices ${counts.weak === 1 ? "has" : "have"} a weak signal`
      : "Most devices have only a fair signal"
  } else {
    verdict = "good"
    summary = "All devices have a usable signal"
  }

  return {
    total: clients.length, measured, counts, avgSignal: mean(signals), bands,
    highBandShare: banded ? high / banded : null, flagged, verdict, summary,
  }
}
