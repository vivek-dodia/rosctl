"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { Loader2, Network } from "lucide-react"
import { formatDistanceToNow } from "date-fns"
import { api, type KeaDeviceDhcpClients } from "@/lib/api"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SectionError } from "@/components/section-error"
import { RelayPorts, onuDetail, onuLabel, parseOnuCircuit, splitCircuit } from "@/components/kea/relay-ports"
import { VendorClassBadge } from "@/components/kea/shared"

/**
 * DHCP clients relayed through this device, from Kea option 82: the relay's remote-id is one of
 * the device's interface MACs, the circuit-id is the port. Snapshot data from the Kea sync;
 * nothing is queried from the device itself.
 */
export function DhcpClientsSection({ deviceId, refreshKey }: { deviceId: number; refreshKey?: number }) {
  const [data, setData] = useState<KeaDeviceDhcpClients | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setError(null)
      setData(await api.getDeviceDhcpClients(deviceId))
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load DHCP clients")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  useEffect(() => { load() }, [load, refreshKey])

  if (loading) return <div className="flex items-center justify-center h-40"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
  if (error) return <SectionError error={error} onRetry={() => { load() }} />
  if (!data) return null

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2"><Network className="h-5 w-5" />DHCP clients by port</h2>
          <p className="text-sm text-muted-foreground">
            {data.total > 0
              ? `${data.total} active lease${data.total === 1 ? "" : "s"} relayed through this device (Kea option 82), across ${data.ports.length} port${data.ports.length === 1 ? "" : "s"}`
              : "No Kea leases name this device as their DHCP relay."}
          </p>
        </div>
        {data.remote_ids.length > 0 && (
          <div className="text-xs text-muted-foreground text-right">
            relay id{data.remote_ids.length === 1 ? "" : "s"}: {data.remote_ids.map((r) => <code key={r} className="ml-1">{r}</code>)}
          </div>
        )}
      </div>

      {data.total === 0 ? (
        <div className="bg-card rounded-lg border border-border p-6 text-sm text-muted-foreground space-y-1">
          <p>Leases are matched to this device by its interface MACs appearing as the option-82 remote-id.</p>
          <p>If this switch does relay DHCP, make sure its relay sends option 82 (RouterOS: <code>/ip dhcp-relay set add-relay-info=yes</code>, or DHCP snooping with <code>add-information-option=yes</code> on the bridge), and that the device info has been refreshed so its interface MACs are known.</p>
        </div>
      ) : (
        <>
          <div className="bg-card rounded-lg border border-border p-4">
            <RelayPorts ports={data.ports} />
          </div>
          <div className="bg-card rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Port</TableHead>
                  <TableHead>VLAN</TableHead>
                  <TableHead>MAC</TableHead>
                  <TableHead>IP</TableHead>
                  <TableHead>Hostname</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Prefix</TableHead>
                  <TableHead>Seen</TableHead>
                  <TableHead>rosctl</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.leases.map((l) => {
                  const [port, vlan] = splitCircuit(l.circuit_id)
                  const onu = parseOnuCircuit(l.circuit_id)
                  return (
                    <TableRow key={l.id}>
                      <TableCell title={onu ? l.circuit_id ?? undefined : undefined}>
                        <code className="text-xs whitespace-nowrap">{onu ? onuLabel(onu) : port ?? "—"}</code>
                        {onu && <div className="text-[11px] text-muted-foreground">{onuDetail(onu)}</div>}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{onu ? "—" : vlan ?? "—"}</TableCell>
                      <TableCell><code className="text-xs">{l.mac}</code></TableCell>
                      <TableCell><code className="text-xs">{l.ip_address}</code></TableCell>
                      <TableCell className="text-sm max-w-[200px] truncate" title={l.hostname ?? undefined}>{l.hostname || <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2"><VendorClassBadge vendorClass={l.vendor_class} />{l.vendor && <span className="text-xs text-muted-foreground truncate max-w-[140px]" title={l.vendor}>{l.vendor}</span>}</div>
                      </TableCell>
                      <TableCell>{l.prefix_id ? <Link href={`/kea-leases/${l.prefix_id}`} className="text-xs hover:underline"><code>{l.prefix}</code></Link> : <span className="text-xs text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="text-xs text-muted-foreground whitespace-nowrap" title={l.first_seen}>since {formatDistanceToNow(new Date(l.first_seen), { addSuffix: true })}</TableCell>
                      <TableCell>
                        {l.device_id ? <Link href={`/devices/${l.device_id}`} className="text-xs px-1.5 py-0.5 rounded bg-primary/10 text-primary hover:underline whitespace-nowrap">{l.device_name || `device ${l.device_id}`}</Link>
                          : l.ap_device_id ? <Link href={`/devices/${l.ap_device_id}`} className="text-xs text-muted-foreground hover:underline whitespace-nowrap" title="Wireless client — the AP it is on">via {l.ap_device_name}</Link>
                          : <span className="text-xs text-muted-foreground">—</span>}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
            {data.total > data.leases.length && <div className="p-3 border-t border-border text-xs text-muted-foreground">Showing {data.leases.length} of {data.total}; narrow it down on the Kea DHCP pages.</div>}
          </div>
        </>
      )}
    </div>
  )
}
