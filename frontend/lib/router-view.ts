/**
 * Presentation rules for the router Simple view: what state the uplink is in, how routing
 * health is worded, and number formatting. Pure functions over `/devices/{id}/router`.
 */
import type { OspfSummary, RouterSummary, RouterUplink } from "@/lib/api"

/** "1.06 Gbps", "350 kbps": decimal units, as link speeds are quoted. */
export function formatBps(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || Number.isNaN(bps)) return "-"
  const units = ["bps", "kbps", "Mbps", "Gbps"]
  let value = Math.max(0, bps)
  let unit = 0
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000
    unit += 1
  }
  const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unit]}`
}

export type UplinkState = "up" | "on-backup" | "link-down" | "none"

export interface UplinkHealth {
  state: UplinkState
  /** The route carrying traffic now, if any */
  active: RouterUplink | null
  /** One plain sentence for the page header */
  summary: string
  ok: boolean
}

/**
 * Is traffic leaving, and over the intended path? The intended path is the default route
 * with the lowest distance; when a higher-distance one is the active route, the router has
 * failed over to its backup.
 */
export function uplinkHealth(uplinks: RouterUplink[]): UplinkHealth {
  const active = uplinks.find((u) => u.active) ?? null
  if (!active) {
    return {
      state: "none", active: null, ok: false,
      summary: uplinks.length ? "No default route is active" : "No default route is configured",
    }
  }
  const via = active.interface ?? active.gateway ?? "an unknown interface"
  if (active.link_running === false) {
    return { state: "link-down", active, ok: false, summary: `The uplink interface ${via} is down` }
  }
  const preferred = Math.min(...uplinks.map((u) => u.distance ?? 255))
  if ((active.distance ?? 255) > preferred) {
    const backup = active.neighbor ? ` through ${active.neighbor}` : ""
    return { state: "on-backup", active, ok: false, summary: `Running on the backup uplink ${via}${backup}` }
  }
  return { state: "up", active, ok: true, summary: `Uplink is up on ${via}` }
}

export type RoutingState = "ok" | "degraded" | "none"

export function ospfState(ospf: OspfSummary | null | undefined): RoutingState {
  if (!ospf) return "none"
  return ospf.neighbors_total > 0 && ospf.neighbors_full === ospf.neighbors_total ? "ok" : "degraded"
}

/** Share of the connection-tracking table in use, 0..100; null when the router does not report it. */
export function connectionUsagePercent(summary: Pick<RouterSummary, "connections" | "connections_max">): number | null {
  if (!summary.connections_max || summary.connections === null || summary.connections === undefined) return null
  return Math.min(100, (summary.connections / summary.connections_max) * 100)
}

export interface RouterNote {
  tone: "bad" | "warn"
  text: string
}

/** Things worth a look besides the uplink itself, most serious first. */
export function routerNotes(summary: RouterSummary): RouterNote[] {
  const notes: RouterNote[] = []
  const down = summary.bgp.filter((s) => !s.established)
  if (down.length) notes.push({ tone: "bad", text: `BGP session down: ${down.map((s) => s.name ?? s.remote_address ?? "?").join(", ")}` })
  if (summary.ospf && ospfState(summary.ospf) === "degraded") {
    const missing = summary.ospf.neighbors_total - summary.ospf.neighbors_full
    notes.push({
      tone: "bad",
      text: summary.ospf.neighbors_total === 0 ? "OSPF is running with no neighbours" : `${missing} OSPF neighbour${missing === 1 ? " is" : "s are"} not fully adjacent`,
    })
  }
  const usage = connectionUsagePercent(summary)
  if (usage !== null && usage >= 80) notes.push({ tone: usage >= 95 ? "bad" : "warn", text: `Connection table is ${Math.round(usage)}% full` })
  for (const server of summary.dhcp_servers) {
    if (server.disabled || !server.pool_total || server.pool_used === null) continue
    const pct = (server.pool_used / server.pool_total) * 100
    if (pct >= 90) notes.push({ tone: pct >= 98 ? "bad" : "warn", text: `DHCP pool ${server.pool ?? server.name} is ${Math.round(pct)}% used` })
  }
  if (summary.management_vpn_ok === false) notes.push({ tone: "warn", text: `Management VPN: ${summary.management_vpn}` })
  for (const [name, state] of Object.entries(summary.health.states)) {
    if (state.toLowerCase() !== "ok") notes.push({ tone: "warn", text: `${name.toUpperCase()} reports ${state}` })
  }
  return notes
}
