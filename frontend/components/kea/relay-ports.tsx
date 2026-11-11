"use client"

import type { KeaRelayPort } from "@/lib/api"
import { cn } from "@/lib/utils"

/**
 * Per-port breakdown of DHCP clients behind a relay (option 82 circuit-id = port:vlan on
 * MikroTik). The VLAN tells you what the port is for: a customer VLAN with one lease and a
 * MikroTik OUI is a CPE; an AP management VLAN port with many leases is an AP uplink.
 */
export function RelayPorts({ ports, compact }: { ports: KeaRelayPort[]; compact?: boolean }) {
  if (ports.length === 0) return <p className="text-xs text-muted-foreground">No leases behind this relay right now.</p>
  const max = ports.reduce((m, p) => Math.max(m, p.leases), 0)
  return (
    <ul className={cn("grid gap-1.5", compact ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-3")}>
      {ports.map((p) => {
        const [port, vlan] = splitCircuit(p.circuit_id)
        const onu = parseOnuCircuit(p.circuit_id)
        return (
          <li key={p.circuit_id ?? "none"} className="rounded-md border border-border px-2.5 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate" title={onu ? p.circuit_id ?? undefined : undefined}>
                <code className="font-medium">{onu ? onuLabel(onu) : port ?? "no circuit-id"}</code>
                {onu && <span className="text-muted-foreground"> · {onu.serial}</span>}
                {!onu && vlan && <span className="text-muted-foreground"> · vlan {vlan}</span>}
              </span>
              <span className="tabular-nums shrink-0">
                {p.leases} lease{p.leases === 1 ? "" : "s"}
                {p.mikrotik > 0 && <span className="text-blue-600 dark:text-blue-400" title="MikroTik OUI — CPE"> · {p.mikrotik} CPE</span>}
              </span>
            </div>
            <div className="h-1 mt-1 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-emerald-500" style={{ width: `${max ? (p.leases / max) * 100 : 0}%` }} />
            </div>
            {(p.prefixes.length > 0 || p.sites.length > 0) && (
              <div className="mt-1 text-[11px] text-muted-foreground truncate" title={[...p.sites, ...p.prefixes].join(", ")}>
                {p.sites.join(", ")}{p.sites.length && p.prefixes.length ? " · " : ""}{p.prefixes.join(", ")}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** "sfp-sfpplus2:50" → ["sfp-sfpplus2", "50"]; "000007.076.SW01 eth 0/14:1076" → ["000007.076.SW01 eth 0/14", "1076"] */
export function splitCircuit(circuit: string | null): [string | null, string | null] {
  if (!circuit) return [null, null]
  // A circuit-id that is a MAC address is not port:vlan, even when its last octet is all digits
  if (/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(circuit)) return [circuit, null]
  const idx = circuit.lastIndexOf(":")
  if (idx > 0 && /^\d+$/.test(circuit.slice(idx + 1))) return [circuit.slice(0, idx), circuit.slice(idx + 1)]
  return [circuit, null]
}

/** Which ONU a lease sits behind, from an OLT's option 82 circuit-id. */
export interface OnuCircuit {
  pon: number             // PON port on the OLT
  onu: number             // ONU id on that PON port
  onuMac: string | null   // lower-case, colon separated; some ONUs report none
  serial: string          // ONU serial, e.g. "TPLG-31A119DA"
  oltMac: string | null   // the OLT field, when the template puts the OLT's MAC there
  oltName: string | null  // the OLT field, when it carries a configured name ("000005.001.OLT02")
}

const MAC_DASHED = "(?:[0-9a-f]{2}-){5}[0-9a-f]{2}"
const IS_MAC_DASHED = new RegExp(`^${MAC_DASHED}$`, "i")
// ONU serial as the OLT writes it: four-character vendor id, dash, eight hex digits ("TPLG-31A119DA")
const ONU_SERIAL = "[a-z0-9]{4}-[0-9a-f]{8}"
const ONU_CIRCUIT = new RegExp(`^(\\d+)-(\\d+)-(?:(.+)-)?(${MAC_DASHED}|)-(${ONU_SERIAL})$`, "i")
const dashedToMac = (mac: string) => mac.replace(/-/g, ":").toLowerCase()

/**
 * OLT circuit-ids are PON-ONU-[OLT-]ONU MAC-serial, dash separated, where OLT is the OLT's MAC
 * or its configured name and the ONU MAC may be empty:
 *   "1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA"
 *   "3-3-000005.001.OLT02-24-2F-D0-38-05-82-TPLG-D0380582"
 *   "1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA"
 *   "4-31-5c-e9-31-c6-74-4e--TPLG-5F2014D6"
 * Read from the end (serial, then ONU MAC); whatever is left in the middle is the OLT.
 * The serial and the OLT name are returned exactly as sent.
 */
export function parseOnuCircuit(circuit: string | null | undefined): OnuCircuit | null {
  const m = circuit ? ONU_CIRCUIT.exec(circuit) : null
  if (!m) return null
  const olt = m[3] ?? null
  const oltIsMac = olt !== null && IS_MAC_DASHED.test(olt)
  return {
    pon: Number(m[1]),
    onu: Number(m[2]),
    oltMac: olt !== null && oltIsMac ? dashedToMac(olt) : null,
    oltName: oltIsMac ? null : olt,
    onuMac: m[4] ? dashedToMac(m[4]) : null,
    serial: m[5],
  }
}

/** "TPLG-31A119DA · f0:a7:31:a1:19:da", or just the serial when the ONU reports no MAC. */
export const onuDetail = (onu: OnuCircuit) => [onu.serial, onu.onuMac].filter(Boolean).join(" · ")

export const onuLabel = (onu: OnuCircuit) => `PON ${onu.pon} · ONU ${onu.onu}`

/** One-line form for tight spots: "PON 1 · ONU 10 (TPLG-31A119DA)", otherwise "port ether3:50". */
export function circuitShort(circuit: string): string {
  const onu = parseOnuCircuit(circuit)
  return onu ? `${onuLabel(onu)} (${onu.serial})` : `port ${circuit}`
}
