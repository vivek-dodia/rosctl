/**
 * Health rules for out-of-band (LTE) devices: modem registration and signal, WireGuard
 * tunnel freshness and which uplink is carrying traffic.
 *
 * Pure functions over the `/devices/{id}/oob` response so the rules can be unit tested.
 */
import type { DefaultRoute, LteModem, WireguardPeer, WireguardTunnel } from "@/lib/api"

export type LteQuality = "excellent" | "good" | "fair" | "poor"

const QUALITY_RANK: Record<LteQuality, number> = { excellent: 3, good: 2, fair: 1, poor: 0 }
export const LTE_QUALITY_LABEL: Record<LteQuality, string> = {
  excellent: "Excellent", good: "Good", fair: "Fair", poor: "Poor",
}

/** Lower bounds of each quality, in the metric's own unit. Below `fair` is poor. */
export const LTE_THRESHOLDS = {
  rsrp: { excellent: -80, good: -90, fair: -100, floor: -120, ceil: -60, unit: "dBm" },
  rsrq: { excellent: -10, good: -15, fair: -20, floor: -25, ceil: -3, unit: "dB" },
  sinr: { excellent: 20, good: 13, fair: 0, floor: -10, ceil: 30, unit: "dB" },
} as const
export type LteMetric = keyof typeof LTE_THRESHOLDS

export function metricQuality(metric: LteMetric, value: number | null | undefined): LteQuality | null {
  if (value === null || value === undefined || Number.isNaN(value)) return null
  const t = LTE_THRESHOLDS[metric]
  if (value >= t.excellent) return "excellent"
  if (value >= t.good) return "good"
  if (value >= t.fair) return "fair"
  return "poor"
}

/** Position of a value on its meter, 0..100. */
export function metricPercent(metric: LteMetric, value: number | null | undefined): number {
  if (value === null || value === undefined || Number.isNaN(value)) return 0
  const t = LTE_THRESHOLDS[metric]
  return Math.round(Math.min(1, Math.max(0, (value - t.floor) / (t.ceil - t.floor))) * 100)
}

/** The weakest of the metrics that are present: one bad number is enough to hurt the link. */
export function worstQuality(qualities: (LteQuality | null)[]): LteQuality | null {
  const known = qualities.filter((q): q is LteQuality => q !== null)
  if (known.length === 0) return null
  return known.reduce((worst, q) => (QUALITY_RANK[q] < QUALITY_RANK[worst] ? q : worst))
}

export type LteState = "connected" | "roaming" | "down" | "disabled" | "unknown" | "none"

export interface LteHealth {
  state: LteState
  /** Overall signal quality; null when the modem reports no signal metrics */
  signal: LteQuality | null
  /** One plain sentence for the page header */
  summary: string
  ok: boolean
}

const REGISTERED = new Set(["registered", "roaming"])
// `status` values that mean the modem has no usable service
const STATUS_DOWN = /no[\s-]?service|not[\s-]|disconnect|search|denied|fail|init|sim|pin|lock/

/**
 * Whether the modem is attached to a network.
 *
 * RouterOS versions and modem firmwares do not all report the same fields, and the interface
 * "running" flag is missing on some, so no single field is required. The link is down only
 * when a field says so; otherwise any positive sign (registered, status connected, an open
 * session, a serving operator, the running flag) counts as up. Returns null when the modem
 * says nothing either way.
 */
export function lteAttached(modem: LteModem): { attached: boolean | null; why: string | null } {
  const registration = (modem.registration_status ?? "").trim().toLowerCase()
  const status = (modem.status ?? "").trim().toLowerCase()
  if (registration && registration !== "unknown" && !REGISTERED.has(registration)) {
    return { attached: false, why: `not registered (${registration})` }
  }
  if (REGISTERED.has(registration) || status === "connected") return { attached: true, why: null }
  if (status && STATUS_DOWN.test(status)) return { attached: false, why: status }
  if (modem.session_uptime || modem.operator || modem.running) return { attached: true, why: null }
  return { attached: null, why: null }
}

export function lteHealth(modem: LteModem | null | undefined): LteHealth {
  if (!modem) return { state: "none", signal: null, summary: "No LTE modem found", ok: false }
  if (modem.disabled) return { state: "disabled", signal: null, summary: "LTE interface is disabled", ok: false }
  if (!modem.monitor_available) {
    return {
      state: modem.running ? "unknown" : "down", signal: null, ok: false,
      summary: modem.running ? "The modem is not reporting its state" : "LTE is down",
    }
  }
  const registration = (modem.registration_status ?? "").trim().toLowerCase()
  const signal = worstQuality([
    metricQuality("rsrp", modem.rsrp), metricQuality("rsrq", modem.rsrq), metricQuality("sinr", modem.sinr),
  ])
  const { attached, why } = lteAttached(modem)
  if (attached === false) {
    return { state: "down", signal, summary: `LTE is down: ${why}`, ok: false }
  }
  if (attached === null) {
    return { state: "unknown", signal, summary: "The modem is not reporting whether it is registered", ok: false }
  }
  const operator = modem.operator ? ` on ${modem.operator}` : ""
  if (registration === "roaming") {
    return { state: "roaming", signal, summary: `LTE is up, roaming${operator}`, ok: true }
  }
  const weak = signal === "poor" ? ", but the signal is poor" : ""
  return { state: "connected", signal, summary: `LTE is up${operator}${weak}`, ok: signal !== "poor" }
}

// -- WireGuard ----------------------------------------------------------------

/** WireGuard renegotiates about every two minutes while traffic flows. */
export const HANDSHAKE_FRESH_SECONDS = 180
export const HANDSHAKE_IDLE_SECONDS = 600

export type PeerState = "up" | "idle" | "stale" | "never" | "disabled"

export function peerState(peer: Pick<WireguardPeer, "disabled" | "last_handshake_seconds">): PeerState {
  if (peer.disabled) return "disabled"
  const s = peer.last_handshake_seconds
  if (s === null || s === undefined) return "never"
  if (s <= HANDSHAKE_FRESH_SECONDS) return "up"
  if (s <= HANDSHAKE_IDLE_SECONDS) return "idle"
  return "stale"
}

export const PEER_STATE_LABEL: Record<PeerState, string> = {
  up: "Up", idle: "Idle", stale: "No recent handshake", never: "Never connected", disabled: "Disabled",
}

export type TunnelState = "up" | "degraded" | "down" | "disabled" | "none"

/** Up when every enabled peer has a fresh handshake; degraded when only some do. */
export function tunnelState(tunnel: WireguardTunnel | null | undefined): TunnelState {
  if (!tunnel) return "none"
  if (tunnel.disabled) return "disabled"
  const peers = tunnel.peers.filter((p) => !p.disabled)
  if (peers.length === 0) return "down"
  const alive = peers.filter((p) => { const s = peerState(p); return s === "up" || s === "idle" }).length
  if (alive === peers.length) return "up"
  return alive > 0 ? "degraded" : "down"
}

// -- Uplink -------------------------------------------------------------------

export type UplinkRole = "lte-active" | "lte-standby" | "lte-only" | "no-lte" | "no-route"

/**
 * Whether LTE is carrying the traffic. Routes arrive sorted by distance, so the first one is
 * the path in use; an OOB box whose first route is LTE while a wired route exists is on backup.
 */
export function uplinkRole(routes: DefaultRoute[]): UplinkRole {
  if (routes.length === 0) return "no-route"
  const hasLte = routes.some((r) => r.via_lte)
  if (!hasLte) return "no-lte"
  if (routes.every((r) => r.via_lte)) return "lte-only"
  return routes[0].via_lte ? "lte-active" : "lte-standby"
}

export const UPLINK_ROLE_TEXT: Record<UplinkRole, string> = {
  "lte-active": "Traffic is using LTE while a wired route also exists",
  "lte-standby": "LTE is standing by behind a wired uplink",
  "lte-only": "LTE is the only uplink",
  "no-lte": "No default route through LTE",
  "no-route": "No active default route",
}

// -- Formatting ---------------------------------------------------------------

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return "-"
  const units = ["B", "KB", "MB", "GB", "TB"]
  let value = Math.max(0, bytes)
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unit]}`
}

/** "3 minutes ago" style text for a handshake age in seconds. */
export function formatAge(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "never"
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  return `${Math.floor(seconds / 86400)}d ago`
}
