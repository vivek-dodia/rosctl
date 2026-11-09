"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { Search, RefreshCw, Loader2, Server, Layers, Tags, Globe, XCircle, ArrowDown, Radio, FileText, AlertTriangle, CircleCheck, CircleX, ClipboardCopy, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { api } from "@/lib/api"

interface MacTraceSectionProps {
  deviceId: number
  refreshKey?: number
}

// Normalize MAC: strip separators, lowercase
function normalizeMac(mac: string): string {
  return mac.replace(/[:\-.\s]/g, "").toLowerCase()
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function matchesMac(record: Record<string, any>, normalizedMac: string): boolean {
  for (const value of Object.values(record)) {
    if (typeof value === "string" && normalizeMac(value).includes(normalizedMac)) {
      return true
    }
  }
  return false
}

interface DhcpLease {
  status: string
  address: string
  mac_address: string
  host_name: string
  server: string
  expires_after?: string
  type?: string
}

interface ArpEntry {
  address: string
  mac_address: string
  interface: string
  status: string
  published: string
}

interface BridgeHost {
  mac_address: string
  on_interface: string
  bridge: string
  vid?: string
  dynamic?: string
  local?: string
  external?: string
}

interface Neighbor {
  identity?: string
  address?: string
  address4?: string
  mac_address?: string
  interface?: string
  board?: string
  platform?: string
  version?: string
  discovered_by?: string
}

interface TraceResult {
  lease: DhcpLease | null
  arpEntries: ArpEntry[]
  bridgeHost: BridgeHost | null
  neighbor: Neighbor | null
  vlans: { vlanId: string; tagged: boolean }[]
  physicalPort: string | null
  bridge: string | null
}

export function MacTraceSection({ deviceId, refreshKey }: MacTraceSectionProps) {
  const [macInput, setMacInput] = useState("")
  const [tracing, setTracing] = useState(false)
  const [result, setResult] = useState<TraceResult | null>(null)
  const [tracedMac, setTracedMac] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const prevRefreshKey = useRef(refreshKey)

  const normalizedSearch = normalizeMac(macInput)
  const isValidInput = normalizedSearch.length >= 2 && /^[0-9a-f]+$/.test(normalizedSearch)

  const runTrace = useCallback(async (mac: string) => {
    const normalized = normalizeMac(mac)
    if (normalized.length < 2) return

    setTracing(true)
    setTracedMac(mac)
    setError(null)

    try {
      // Steps 1-4 in parallel: DHCP, ARP, Bridge Hosts, Neighbors
      const [dhcpResp, arpResp, bridgeHostResp, neighborResp] = await Promise.all([
        api.executeCommand(deviceId, "/ip/dhcp-server/lease/print", true).catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/arp/print detail", true).catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/host/print", true).catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/neighbor/print detail", true).catch(() => ({ success: false, data: [] })),
      ])

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dhcpData: any[] = dhcpResp.success && Array.isArray(dhcpResp.data) ? dhcpResp.data : []
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const arpData: any[] = arpResp.success && Array.isArray(arpResp.data) ? arpResp.data : []
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const bridgeHostData: any[] = bridgeHostResp.success && Array.isArray(bridgeHostResp.data) ? bridgeHostResp.data : []
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const neighborData: any[] = neighborResp.success && Array.isArray(neighborResp.data) ? neighborResp.data : []

      const lease = dhcpData.find((row) => matchesMac(row, normalized)) as DhcpLease | undefined
      const arpEntries = arpData.filter((row) => matchesMac(row, normalized)) as ArpEntry[]
      const bridgeHost = bridgeHostData.find((row) => matchesMac(row, normalized)) as BridgeHost | undefined

      const physicalPort = bridgeHost?.on_interface || null
      const bridge = bridgeHost?.bridge || null

      // Find neighbor on the same physical port
      // RouterOS neighbor interface field may contain comma-separated values (e.g. "sfp-sfpplus11,BR-CGNAT")
      // Only match on physical port name, not bridge name, to avoid false matches
      const neighbor = physicalPort
        ? (neighborData.find((n: Neighbor) => {
            const ifaces = (n.interface || "").split(",").map((s: string) => s.trim())
            return ifaces.includes(physicalPort)
          }) as Neighbor | undefined) || null
        : null

      // Step 4: Bridge VLANs — find VLAN membership for the physical port
      const vlans: { vlanId: string; tagged: boolean }[] = []

      if (physicalPort) {
        const vlanResp = await api.executeCommand(deviceId, "/interface/bridge/vlan/print detail", true).catch(() => ({ success: false, data: [] }))
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const vlanData: any[] = vlanResp.success && Array.isArray(vlanResp.data) ? vlanResp.data : []

        for (const row of vlanData) {
          const tagged = (row["tagged"] || "").split(",").map((s: string) => s.trim())
          const untagged = (row["untagged"] || "").split(",").map((s: string) => s.trim())
          const vlanIds = row["vlan_ids"] || ""

          if (tagged.includes(physicalPort)) {
            vlans.push({ vlanId: vlanIds, tagged: true })
          } else if (untagged.includes(physicalPort)) {
            vlans.push({ vlanId: vlanIds, tagged: false })
          }
        }
      }

      setResult({
        lease: lease || null,
        arpEntries,
        bridgeHost: bridgeHost || null,
        neighbor,
        vlans,
        physicalPort,
        bridge,
      })
    } catch {
      setError("Failed to trace MAC address")
    } finally {
      setTracing(false)
    }
  }, [deviceId])

  // Re-run trace on refreshKey change
  useEffect(() => {
    if (prevRefreshKey.current !== refreshKey && result && tracedMac) {
      prevRefreshKey.current = refreshKey
      runTrace(tracedMac)
    }
  }, [refreshKey, result, tracedMac, runTrace])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isValidInput) {
      runTrace(macInput)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Ethernet - MAC Address Trace</h2>
          <p className="text-sm text-muted-foreground">Trace a MAC through DHCP, ARP, bridge hosts, and VLANs</p>
        </div>
        {result && (
          <Button variant="outline" size="sm" onClick={() => runTrace(tracedMac)} disabled={tracing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${tracing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        )}
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={macInput}
            onChange={(e) => setMacInput(e.target.value)}
            placeholder="Enter MAC address or partial (e.g. 12:8F)"
            className="w-full pl-10 pr-4 py-2.5 bg-card border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground/20 font-mono"
            disabled={tracing}
          />
        </div>
        <Button type="submit" disabled={!isValidInput || tracing} size="default">
          {tracing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
          Trace
        </Button>
      </form>

      {/* Loading */}
      {tracing && !result && (
        <div className="flex items-center justify-center h-48 bg-card rounded-lg">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-foreground" />
            <p className="text-sm text-muted-foreground">Tracing MAC address...</p>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div className="bg-card rounded-lg p-6 text-center">
          <XCircle className="h-5 w-5 text-destructive mx-auto mb-2" />
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="flex flex-col gap-3">
          {/* Traced MAC summary */}
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted-foreground">
              Traced <code className="bg-secondary px-1.5 py-0.5 rounded font-mono text-foreground">{tracedMac}</code>
            </span>
          </div>

          {/* Step 1: DHCP Lease */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                <Server className="h-4 w-4 text-foreground" />
              </div>
              <h3 className="font-medium text-foreground flex-1">DHCP Lease</h3>
              {result.lease ? (
                <Badge variant="default">Found</Badge>
              ) : (
                <Badge variant="secondary">No lease</Badge>
              )}
            </div>

            {result.lease ? (
              <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Field label="Status" value={result.lease.status} highlight={result.lease.status === "bound"} />
                <Field label="IP Address" value={result.lease.address} mono />
                <Field label="MAC" value={result.lease.mac_address} mono />
                <Field label="Hostname" value={result.lease.host_name || "-"} />
                <Field label="DHCP Server" value={result.lease.server} />
                <Field label="Type" value={result.lease.type || "-"} />
              </div>
            ) : (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">No DHCP lease found for this MAC</p>
              </div>
            )}
          </div>

          {/* Arrow connector */}
          <div className="flex justify-center">
            <ArrowDown className="h-4 w-4 text-muted-foreground" />
          </div>

          {/* Step 2: ARP Table */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                <Globe className="h-4 w-4 text-foreground" />
              </div>
              <h3 className="font-medium text-foreground flex-1">ARP Table</h3>
              <Badge variant={result.arpEntries.length > 0 ? "default" : "secondary"}>
                {result.arpEntries.length > 0 ? `${result.arpEntries.length} entr${result.arpEntries.length === 1 ? "y" : "ies"}` : "No entries"}
              </Badge>
            </div>

            {result.arpEntries.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-muted-foreground text-sm border-b border-border">
                      <th className="p-3 text-left font-medium">IP Address</th>
                      <th className="p-3 text-left font-medium">Interface</th>
                      <th className="p-3 text-left font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.arpEntries.map((arp, idx) => (
                      <tr
                        key={idx}
                        className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                      >
                        <td className="p-3">
                          <code className="text-sm text-foreground font-mono">{arp.address}</code>
                        </td>
                        <td className="p-3">
                          <code className="text-sm text-foreground font-mono">{arp.interface}</code>
                        </td>
                        <td className="p-3">
                          <Badge
                            variant={arp.status === "reachable" || arp.status === "permanent" ? "default" : "secondary"}
                            className="text-xs"
                          >
                            {arp.status || "-"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">No ARP entries found for this MAC</p>
              </div>
            )}
          </div>

          {/* Arrow connector */}
          <div className="flex justify-center">
            <ArrowDown className="h-4 w-4 text-muted-foreground" />
          </div>

          {/* Step 3: Bridge Host (Physical Port) */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                <Layers className="h-4 w-4 text-foreground" />
              </div>
              <h3 className="font-medium text-foreground flex-1">Bridge Host</h3>
              {result.bridgeHost ? (
                <Badge variant="default">Found</Badge>
              ) : (
                <Badge variant="secondary">Not learned</Badge>
              )}
            </div>

            {result.bridgeHost ? (
              <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
                <Field label="Physical Port" value={result.bridgeHost.on_interface} mono highlight />
                <Field label="Bridge" value={result.bridgeHost.bridge} mono />
                <Field label="MAC" value={result.bridgeHost.mac_address} mono />
                <Field label="VLAN ID" value={result.bridgeHost.vid || "-"} />
                <Field label="Type" value={result.bridgeHost.dynamic === "true" ? "Dynamic" : result.bridgeHost.local === "true" ? "Local" : result.bridgeHost.external === "true" ? "External" : "Static"} />
              </div>
            ) : null}

            {/* Neighbor on same port */}
            {result.bridgeHost && result.neighbor && (
              <div className="border-t border-border">
                <div className="flex items-center gap-3 px-4 py-3 bg-secondary/30">
                  <Radio className="h-4 w-4 text-muted-foreground" />
                  <span className="text-sm font-medium text-foreground">Neighbor on {result.physicalPort}</span>
                </div>
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <Field label="Identity" value={result.neighbor.identity || "-"} highlight />
                  <Field label="IP Address" value={result.neighbor.address4 || result.neighbor.address || "-"} mono />
                  <Field label="MAC" value={result.neighbor.mac_address || "-"} mono />
                  <Field label="Board" value={result.neighbor.board || "-"} />
                  <Field label="Platform" value={result.neighbor.platform || "-"} />
                  <Field label="Version" value={result.neighbor.version || "-"} />
                </div>
              </div>
            )}

            {result.bridgeHost && !result.neighbor && (
              <div className="border-t border-border px-4 py-3 flex items-center gap-2">
                <Radio className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm text-muted-foreground">No neighbor discovered on {result.physicalPort}</span>
              </div>
            )}

            {!result.bridgeHost && (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">MAC not found in bridge host table</p>
              </div>
            )}
          </div>

          {/* Arrow connector */}
          <div className="flex justify-center">
            <ArrowDown className="h-4 w-4 text-muted-foreground" />
          </div>

          {/* Step 4: VLAN Membership */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                <Tags className="h-4 w-4 text-foreground" />
              </div>
              <h3 className="font-medium text-foreground flex-1">
                VLAN Membership{result.physicalPort ? ` for ${result.physicalPort}` : ""}
              </h3>
              <Badge variant={result.vlans.length > 0 ? "default" : "secondary"}>
                {result.vlans.length}
              </Badge>
            </div>

            {!result.physicalPort ? (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">No physical port identified — cannot look up VLANs</p>
              </div>
            ) : result.vlans.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">No VLAN entries found for {result.physicalPort}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-muted-foreground text-sm border-b border-border">
                      <th className="p-3 text-left font-medium">VLAN ID</th>
                      <th className="p-3 text-left font-medium">Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.vlans.map((vlan, idx) => (
                      <tr
                        key={idx}
                        className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                      >
                        <td className="p-3">
                          <code className="text-sm text-foreground font-mono">{vlan.vlanId}</code>
                        </td>
                        <td className="p-3">
                          <Badge variant={vlan.tagged ? "outline" : "default"} className="text-xs">
                            {vlan.tagged ? "Tagged" : "Untagged"}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Arrow connector */}
          <div className="flex justify-center">
            <ArrowDown className="h-4 w-4 text-muted-foreground" />
          </div>

          {/* Trace Summary */}
          {(() => {
            const summary = buildTraceSummary(result, tracedMac)
            const copyToClipboard = () => {
              const parts = [
                `Status: ${summary.statusReason}`,
                "",
                ...summary.lines,
              ]
              if (summary.warnings.length > 0) {
                parts.push("", "Warnings:", ...summary.warnings.map(w => `  - ${w}`))
              }
              navigator.clipboard.writeText(parts.join("\n"))
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }
            return (
              <div className="bg-card rounded-lg overflow-hidden">
                <div className="flex items-center gap-3 p-4 border-b border-border">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                    <FileText className="h-4 w-4 text-foreground" />
                  </div>
                  <h3 className="font-medium text-foreground flex-1">Trace Summary</h3>
                  <button
                    onClick={copyToClipboard}
                    className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary/50 transition-colors"
                    title="Copy summary to clipboard"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <ClipboardCopy className="h-4 w-4" />
                    )}
                  </button>
                </div>

                {/* Status conclusion */}
                <div className={`flex items-center gap-3 px-4 py-3 border-b border-border ${
                  summary.status === "online" ? "bg-emerald-500/10" :
                  summary.status === "offline" ? "bg-red-500/10" :
                  "bg-yellow-500/10"
                }`}>
                  {summary.status === "online" ? (
                    <CircleCheck className="h-4 w-4 text-emerald-500 flex-shrink-0" />
                  ) : summary.status === "offline" ? (
                    <CircleX className="h-4 w-4 text-red-500 flex-shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-yellow-500 flex-shrink-0" />
                  )}
                  <p className={`text-sm font-medium ${
                    summary.status === "online" ? "text-emerald-500" :
                    summary.status === "offline" ? "text-red-500" :
                    "text-yellow-500"
                  }`}>{summary.statusReason}</p>
                </div>

                {/* Main summary lines */}
                <div className="p-4 flex flex-col gap-3">
                  {summary.lines.map((line, idx) => (
                    <p key={idx} className="text-sm text-muted-foreground leading-relaxed">{line}</p>
                  ))}
                </div>

                {/* Warnings */}
                {summary.warnings.length > 0 && (
                  <div className="border-t border-border p-4 flex flex-col gap-2">
                    {summary.warnings.map((warning, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-yellow-500 flex-shrink-0 mt-0.5" />
                        <p className="text-sm text-yellow-500 leading-relaxed">{warning}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })()}
        </div>
      )}
    </div>
  )
}

interface TraceSummary {
  lines: string[]
  warnings: string[]
  status: "online" | "offline" | "uncertain"
  statusReason: string
}

function buildTraceSummary(result: TraceResult, tracedMac: string): TraceSummary {
  const lines: string[] = []
  const warnings: string[] = []

  // DHCP summary
  if (result.lease) {
    let line = `The MAC address ${tracedMac} has an active DHCP lease from server "${result.lease.server}"`
    if (result.lease.address) line += ` with IP address ${result.lease.address}`
    if (result.lease.host_name) line += ` and hostname "${result.lease.host_name}"`
    line += `. The lease status is ${result.lease.status}.`
    lines.push(line)
  } else {
    lines.push(`No DHCP lease was found for ${tracedMac}. This device may be using a static IP configuration, or its lease may have expired.`)
  }

  // ARP summary
  if (result.arpEntries.length > 0) {
    if (result.arpEntries.length === 1) {
      const arp = result.arpEntries[0]
      lines.push(`The ARP table shows this MAC resolving to ${arp.address} on interface ${arp.interface} (${arp.status || "unknown status"}).`)
    } else {
      const ips = result.arpEntries.map(a => a.address).join(", ")
      lines.push(`The ARP table has ${result.arpEntries.length} entries for this MAC across IPs: ${ips}. Multiple ARP entries may indicate the device has multiple IP addresses or is present on multiple subnets.`)
    }
  } else {
    lines.push(`No ARP entry was found for this MAC. The device may not have communicated at Layer 3 recently, or its ARP entry may have timed out.`)
  }

  // Bridge host summary with age context (#5)
  if (result.bridgeHost) {
    if (result.bridgeHost.dynamic === "true") {
      lines.push(`The bridge host table shows this MAC is a dynamically learned entry on physical port ${result.bridgeHost.on_interface}, which is a member of bridge ${result.bridgeHost.bridge}. A dynamic entry means the switch recently saw frames from this MAC on this port.`)
    } else if (result.bridgeHost.local === "true") {
      lines.push(`The bridge host table shows this MAC as a local entry on ${result.bridgeHost.on_interface} (bridge ${result.bridgeHost.bridge}). A local entry means this is the router's own MAC address on this interface.`)
    } else if (result.bridgeHost.external === "true") {
      lines.push(`The bridge host table shows this MAC as an external entry on ${result.bridgeHost.on_interface} (bridge ${result.bridgeHost.bridge}). An external entry means this MAC was learned from another bridge or forwarded from outside the local bridge domain.`)
    } else {
      lines.push(`The bridge host table shows this MAC as a static entry on physical port ${result.bridgeHost.on_interface} (bridge ${result.bridgeHost.bridge}). A static entry was manually configured and will persist even if no traffic is seen from this MAC.`)
    }
  } else {
    lines.push(`This MAC was not found in the bridge host table. The device may not be connected to a bridged port, or the bridge host entry may have aged out.`)
  }

  // VLAN summary
  if (result.physicalPort && result.vlans.length > 0) {
    const tagged = result.vlans.filter(v => v.tagged).map(v => v.vlanId)
    const untagged = result.vlans.filter(v => !v.tagged).map(v => v.vlanId)
    const parts: string[] = []
    if (untagged.length > 0) parts.push(`untagged on VLAN ${untagged.join(", ")}`)
    if (tagged.length > 0) parts.push(`tagged on VLAN${tagged.length > 1 ? "s" : ""} ${tagged.join(", ")}`)
    lines.push(`Port ${result.physicalPort} is ${parts.join(" and ")}. ${untagged.length > 0 ? `Traffic from this device arrives untagged and is assigned to VLAN ${untagged[0]}.` : "All traffic on this port is tagged."}`)
  } else if (result.physicalPort) {
    lines.push(`No VLAN membership was found for ${result.physicalPort}. Bridge VLAN filtering may not be enabled, or the port may use the default VLAN.`)
  }

  // Neighbor summary
  if (result.neighbor) {
    const n = result.neighbor
    const ip = n.address4 || n.address || "unknown IP"
    lines.push(`The upstream device on ${result.physicalPort} is "${n.identity || "unknown"}" (${n.board || "unknown board"}, ${n.platform || "unknown platform"}, version ${n.version || "unknown"}), reachable at ${ip}. This means the traced MAC is behind or directly on this neighboring device.`)
  } else if (result.physicalPort) {
    lines.push(`No neighbor was discovered on ${result.physicalPort} via MNDP/LLDP/CDP. The connected device may not support neighbor discovery protocols, or it could be an end-user device (PC, phone, etc.) rather than network equipment.`)
  }

  // Cross-reference checks (#1)
  if (result.lease && result.arpEntries.length > 0) {
    const leaseIp = result.lease.address
    const arpIps = result.arpEntries.map(a => a.address)
    if (leaseIp && !arpIps.includes(leaseIp)) {
      warnings.push(`IP mismatch: DHCP lease shows ${leaseIp}, but ARP table has ${arpIps.join(", ")}. The device may have changed IP, or the lease could be stale.`)
    }
  }

  // Warnings / anomalies (#6)
  if (result.lease && result.lease.status === "bound" && result.arpEntries.length === 0) {
    warnings.push(`DHCP lease is bound but no ARP entry exists. The device may have obtained a lease but hasn't communicated at Layer 3 yet, or its ARP entry has timed out.`)
  }

  if (result.arpEntries.some(a => !a.status || a.status === "incomplete")) {
    warnings.push(`One or more ARP entries are incomplete. The device is not responding to ARP requests, which may indicate it is powered off or has a firewall blocking ARP.`)
  }

  if (result.arpEntries.length > 1) {
    const uniqueIps = new Set(result.arpEntries.map(a => a.address))
    if (uniqueIps.size > 1) {
      warnings.push(`This MAC has ${uniqueIps.size} different IP addresses in the ARP table. This could indicate a multi-homed device, IP conflict, or a device operating across multiple subnets.`)
    }
  }

  if (result.neighbor && result.neighbor.mac_address) {
    const neighborMacNorm = result.neighbor.mac_address.replace(/[:\-.\s]/g, "").toLowerCase()
    const tracedMacNorm = tracedMac.replace(/[:\-.\s]/g, "").toLowerCase()
    if (neighborMacNorm !== tracedMacNorm) {
      warnings.push(`The neighbor on ${result.physicalPort} has MAC ${result.neighbor.mac_address}, which differs from the traced MAC. The traced device is behind the neighbor (${result.neighbor.identity || "unknown"}), not the neighbor itself.`)
    }
  }

  if (result.bridgeHost?.external === "true") {
    warnings.push(`This MAC is marked as external in the bridge host table. It was learned from outside the local bridge domain, possibly via a connected bridge or mesh network.`)
  }

  if (!result.lease && result.arpEntries.length === 0 && !result.bridgeHost) {
    warnings.push(`No trace data found at all. The MAC address may be incorrect, the device may have never connected to this router, or all entries have expired.`)
  }

  // Device status conclusion (#2)
  let status: "online" | "offline" | "uncertain" = "uncertain"
  let statusReason = ""

  const hasBoundLease = result.lease?.status === "bound"
  const hasCompleteArp = result.arpEntries.some(a => a.status === "reachable" || a.status === "stale" || a.status === "permanent")
  const hasDynamicHost = result.bridgeHost?.dynamic === "true"

  if (hasBoundLease && hasCompleteArp && hasDynamicHost) {
    status = "online"
    statusReason = "Device appears online — active DHCP lease, valid ARP entry, and MAC is being learned on the bridge."
  } else if (hasDynamicHost && (hasBoundLease || hasCompleteArp)) {
    status = "online"
    statusReason = "Device appears online — MAC is actively learned on the bridge" + (hasBoundLease ? " with an active DHCP lease." : " with a valid ARP entry.")
  } else if (hasDynamicHost) {
    status = "online"
    statusReason = "Device appears online — MAC is being dynamically learned on the bridge, but has no active DHCP lease or ARP entry. It may be a Layer 2-only device."
  } else if (!result.lease && result.arpEntries.length === 0 && !result.bridgeHost) {
    status = "offline"
    statusReason = "Device appears offline — no DHCP lease, no ARP entry, and no bridge host entry found."
  } else if (result.bridgeHost?.local === "true") {
    status = "online"
    statusReason = "This is a local MAC address belonging to the router itself."
  } else {
    status = "uncertain"
    const signals: string[] = []
    if (result.lease) signals.push(`DHCP lease (${result.lease.status})`)
    if (result.arpEntries.length > 0) signals.push(`${result.arpEntries.length} ARP entr${result.arpEntries.length === 1 ? "y" : "ies"}`)
    if (result.bridgeHost) signals.push(`static bridge host entry`)
    statusReason = `Device status is uncertain. Found: ${signals.length > 0 ? signals.join(", ") : "minimal data"}. The device may be intermittently connected or the data may be stale.`
  }

  return { lines, warnings, status, statusReason }
}

function Field({ label, value, mono, highlight }: { label: string; value: string; mono?: boolean; highlight?: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={`text-sm ${mono ? "font-mono" : ""} ${highlight ? "text-foreground font-medium" : "text-foreground"}`}>
        {value}
      </span>
    </div>
  )
}
