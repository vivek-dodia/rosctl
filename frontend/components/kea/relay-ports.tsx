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
        return (
          <li key={p.circuit_id ?? "none"} className="rounded-md border border-border px-2.5 py-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate">
                <code className="font-medium">{port ?? "no circuit-id"}</code>
                {vlan && <span className="text-muted-foreground"> · vlan {vlan}</span>}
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
  const idx = circuit.lastIndexOf(":")
  if (idx > 0 && /^\d+$/.test(circuit.slice(idx + 1))) return [circuit.slice(0, idx), circuit.slice(idx + 1)]
  return [circuit, null]
}
