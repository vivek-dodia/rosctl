/**
 * Presentation rules for the switch Simple view: how ports are arranged on the faceplate,
 * what state each one shows, and how "what is plugged in here" is worded.
 *
 * Pure functions over the `/devices/{id}/switch` response so they can be unit tested.
 */
import type { PortHost, SwitchPort } from "@/lib/api"

export type PortTone = "issue" | "disabled" | "down" | "slow" | "up"

/** A copper port linked below its own best speed, e.g. 100 Mbps on a gigabit port. */
export function isSlowLink(port: SwitchPort): boolean {
  return port.running && !port.disabled && port.kind === "rj45"
    && !!port.rate_mbps && !!port.max_rate_mbps && port.rate_mbps < port.max_rate_mbps
}

/** Why a slow link is slow, in one sentence; null for any other port. */
export function slowLinkNote(port: SwitchPort): string | null {
  if (!isSlowLink(port)) return null
  return `Linked at ${port.rate} on a port that can do more: usually a bad cable, or a device that only supports ${port.rate}`
}

/**
 * The single state a port is drawn in. A fault (red) outranks a slow link (orange), which
 * outranks a healthy one (green).
 */
export function portTone(port: SwitchPort): PortTone {
  if (port.disabled) return "disabled"
  if (port.issues.length > 0) return "issue"
  if (!port.running) return "down"
  if (isSlowLink(port)) return "slow"
  return "up"
}

export const PORT_TONE_LABEL: Record<PortTone, string> = {
  up: "Connected", slow: "Connected below full speed", down: "No link", disabled: "Disabled", issue: "Needs attention",
}

const COPPER = new Set(["rj45", "combo"])
const OPTIC_ORDER: Record<string, number> = { sfp: 0, "sfp+": 1, sfp28: 2, qsfp: 3, other: 4 }
/** Label prefix that keeps cage families apart when their numbers restart at 1 */
const LABEL_PREFIX: Record<string, string> = { qsfp: "Q", sfp28: "S" }

/** More copper columns than this and the panel is drawn with compact jacks so it still fits. */
export const COMPACT_COLUMN_THRESHOLD = 14

export function faceplateSize(layout: Pick<FaceplateLayout, "copper">): "md" | "sm" {
  return layout.copper.length > COMPACT_COLUMN_THRESHOLD ? "sm" : "md"
}

/** One column of the panel. A single-row panel only fills `bottom`. */
export interface FaceplateColumn {
  top: SwitchPort | null
  bottom: SwitchPort | null
}

export interface FaceplateLayout {
  /** Columns left to right */
  copper: FaceplateColumn[]
  optics: FaceplateColumn[]
  copperRows: 1 | 2
  opticRows: 1 | 2
}

function columns(ports: SwitchPort[], twoRows: boolean): FaceplateColumn[] {
  if (!twoRows) return ports.map((p) => ({ top: null, bottom: p }))
  const out: FaceplateColumn[] = []
  // MikroTik numbers each column bottom first: port 1 under port 2, port 3 under port 4
  for (let i = 0; i < ports.length; i += 2) out.push({ bottom: ports[i], top: ports[i + 1] ?? null })
  return out
}

/**
 * Arrange ports the way MikroTik prints them on the front panel: copper on the left, cages on
 * the right, numbered from the left. More than 8 copper ports are stacked in two rows with
 * the odd number at the bottom (2 over 1, 4 over 3); more than 4 cages likewise.
 */
export function layoutFaceplate(ports: SwitchPort[]): FaceplateLayout {
  const byNumber = (a: SwitchPort, b: SwitchPort) => (a.number ?? 1e6) - (b.number ?? 1e6) || a.name.localeCompare(b.name)
  // Cages are grouped by family (SFP, SFP+, SFP28, QSFP) so each family counts 1, 2, 3… in a row
  const byFamily = (a: SwitchPort, b: SwitchPort) => (OPTIC_ORDER[a.kind] ?? 9) - (OPTIC_ORDER[b.kind] ?? 9) || byNumber(a, b)
  const copper = ports.filter((p) => COPPER.has(p.kind)).sort(byNumber)
  const optics = ports.filter((p) => !COPPER.has(p.kind)).sort(byFamily)
  const copperTwo = copper.length > 8
  const opticTwo = optics.length > 4
  return {
    copper: columns(copper, copperTwo), optics: columns(optics, opticTwo),
    copperRows: copperTwo ? 2 : 1, opticRows: opticTwo ? 2 : 1,
  }
}

/** Short label under a jack: the factory number, or the name when the port has none. */
export function portLabel(port: SwitchPort): string {
  if (port.number === null || port.number === undefined) return port.name
  return `${LABEL_PREFIX[port.kind] ?? ""}${port.number}`
}

export function hostName(host: PortHost): string {
  return host.device_name || host.hostname || host.vendor || host.mac_address
}

export interface PortConnection {
  /** What to call the thing on the other end, or null when nothing is known */
  title: string | null
  /** Extra line: model, far port, IP */
  detail: string | null
  /** rosctl device to link to, when the far end is managed */
  deviceId: number | null
  kind: "switch" | "device" | "many" | "none"
}

/** One-line answer to "what is plugged into this port?". */
export function portConnection(port: SwitchPort): PortConnection {
  const n = port.neighbor
  if (n && (n.identity || n.mac_address)) {
    const bits = [n.board, n.remote_port ? `its port ${n.remote_port}` : null].filter(Boolean)
    return {
      title: n.device_name || n.identity || n.mac_address, detail: bits.length ? bits.join(" · ") : null,
      deviceId: n.device_id, kind: "switch",
    }
  }
  if (port.hosts_count === 1 && port.hosts[0]) {
    const h = port.hosts[0]
    const bits = [h.device_role, h.ip_address, h.device_name || h.hostname ? h.vendor : null].filter(Boolean)
    return { title: hostName(h), detail: bits.length ? bits.join(" · ") : null, deviceId: h.device_id, kind: "device" }
  }
  if (port.hosts_count > 1) {
    const managed = port.hosts.find((h) => h.device_id !== null)
    const lead = managed ? `${hostName(managed)} and ${port.hosts_count - 1} more` : `${port.hosts_count} devices`
    return { title: lead, detail: null, deviceId: managed?.device_id ?? null, kind: "many" }
  }
  return { title: null, detail: null, deviceId: null, kind: "none" }
}

export function vlanSummary(port: SwitchPort): string | null {
  if (port.mode === "trunk") {
    const n = port.tagged_vlans.length
    const list = n <= 6 ? port.tagged_vlans.join(", ") : `${port.tagged_vlans.slice(0, 6).join(", ")} +${n - 6}`
    return `Trunk · VLAN ${list}${port.pvid && port.pvid !== 1 ? ` · native ${port.pvid}` : ""}`
  }
  if (port.mode === "access" && port.pvid !== null) return `Access · VLAN ${port.pvid}`
  return null
}

export function linkSummary(port: SwitchPort): string {
  if (port.disabled) return "Disabled"
  if (!port.running) return "No link"
  const duplex = port.full_duplex === false ? " half duplex" : ""
  return `${port.rate ?? "Link up"}${duplex}`
}

export function poeSummary(port: SwitchPort): string | null {
  const poe = port.poe
  if (!poe) return null
  if (poe.status === "powered-on") {
    return `Powering ${poe.watts !== null ? `${poe.watts.toFixed(1)} W` : "a device"}${poe.voltage !== null ? ` at ${poe.voltage.toFixed(1)} V` : ""}`
  }
  if (poe.status === "waiting-for-load") return "PoE ready, nothing drawing power"
  if (poe.mode === "off") return "PoE off"
  return poe.status ? `PoE ${poe.status}` : null
}

export function opticSummary(port: SwitchPort): string | null {
  const sfp = port.sfp
  if (!sfp) return null
  if (!sfp.present) return "Empty cage"
  const name = [sfp.vendor, sfp.part_number].filter(Boolean).join(" ") || "Module"
  const levels = sfp.rx_power_dbm !== null || sfp.tx_power_dbm !== null
    ? ` · RX ${sfp.rx_power_dbm !== null ? `${sfp.rx_power_dbm.toFixed(1)} dBm` : "-"} / TX ${sfp.tx_power_dbm !== null ? `${sfp.tx_power_dbm.toFixed(1)} dBm` : "-"}`
    : " · no optical diagnostics"
  return `${name}${levels}${sfp.temperature_c !== null ? ` · ${Math.round(sfp.temperature_c)} °C` : ""}`
}
