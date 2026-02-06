"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import { Search, RefreshCw, Loader2, Globe, Server, Layers, Network, Cable, Tags, FileText, Shuffle } from "lucide-react"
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

// Generate +/-1 byte variations of a normalized hex string
// e.g. "20d0" → ["1fd0", "21d0", "20cf", "20d1"]
function generateMacVariations(normalizedMac: string): string[] {
  // Pad to even length so we can split into bytes
  const hex = normalizedMac.length % 2 === 1 ? "0" + normalizedMac : normalizedMac
  const bytes: number[] = []
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.slice(i, i + 2), 16))
  }

  const variations = new Set<string>()
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]
    for (const delta of [-1, 1]) {
      const varied = b + delta
      if (varied < 0 || varied > 0xff) continue
      const newBytes = [...bytes]
      newBytes[i] = varied
      const variant = newBytes.map((v) => v.toString(16).padStart(2, "0")).join("")
      variations.add(variant)
    }
  }
  return [...variations]
}

// Extract all MAC-like values from a record
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractMacs(record: Record<string, any>): string[] {
  const macs: string[] = []
  for (const value of Object.values(record)) {
    if (typeof value === "string") {
      // Match MAC-like patterns: at least 4 hex chars with optional separators
      const normalized = normalizeMac(value)
      if (/^[0-9a-f]{4,12}$/.test(normalized)) {
        macs.push(normalized)
      }
    }
  }
  return macs
}

interface FuzzyMatch {
  mac: string          // the actual MAC found in data
  variation: string    // the variation pattern that matched
  source: string       // which data source (card title)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  row: Record<string, any>
}

interface TraceCardConfig {
  id: string
  title: string
  icon: React.ElementType
  command: string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: { key: string; label: string; render?: (val: any, row: any) => React.ReactNode }[]
}

const TRACE_CARDS: TraceCardConfig[] = [
  {
    id: "arp",
    title: "ARP Table",
    icon: Globe,
    command: "/ip/arp/print detail",
    columns: [
      { key: "address", label: "IP" },
      { key: "mac-address", label: "MAC" },
      { key: "interface", label: "Interface" },
      { key: "dynamic", label: "Dynamic" },
    ],
  },
  {
    id: "dhcp",
    title: "DHCP Leases",
    icon: Server,
    command: "/ip/dhcp-server/lease/print",
    columns: [
      { key: "address", label: "IP" },
      { key: "mac-address", label: "MAC" },
      { key: "host-name", label: "Hostname" },
      { key: "server", label: "Server" },
      { key: "status", label: "Status" },
    ],
  },
  {
    id: "bridge-fdb",
    title: "Bridge FDB",
    icon: Layers,
    command: "/interface/bridge/host/print",
    columns: [
      { key: "mac-address", label: "MAC" },
      { key: "bridge", label: "Bridge" },
      { key: "on-interface", label: "Port" },
      { key: "vid", label: "VLAN ID" },
      { key: "age", label: "Age" },
    ],
  },
  {
    id: "interfaces",
    title: "Interfaces",
    icon: Network,
    command: "/interface/print detail",
    columns: [
      { key: "name", label: "Name" },
      { key: "type", label: "Type" },
      { key: "mac-address", label: "MAC" },
      { key: "running", label: "Running" },
      { key: "disabled", label: "Disabled" },
    ],
  },
  {
    id: "bridge-ports",
    title: "Bridge Ports",
    icon: Cable,
    command: "/interface/bridge/port/print detail",
    columns: [
      { key: "interface", label: "Interface" },
      { key: "bridge", label: "Bridge" },
      { key: "pvid", label: "PVID" },
      { key: "trusted", label: "Trusted" },
    ],
  },
  {
    id: "bridge-vlans",
    title: "Bridge VLANs",
    icon: Tags,
    command: "/interface/bridge/vlan/print detail",
    columns: [
      { key: "bridge", label: "Bridge" },
      { key: "vlan-ids", label: "VLAN IDs" },
      { key: "tagged", label: "Tagged" },
      { key: "untagged", label: "Untagged" },
    ],
  },
  {
    id: "logs",
    title: "Logs",
    icon: FileText,
    command: "/log/print",
    columns: [
      { key: "time", label: "Time" },
      { key: "topics", label: "Topics" },
      { key: "message", label: "Message" },
    ],
  },
]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TraceResults = Record<string, any[]>

export function MacTraceSection({ deviceId, refreshKey }: MacTraceSectionProps) {
  const [macInput, setMacInput] = useState("")
  const [tracing, setTracing] = useState(false)
  const [results, setResults] = useState<TraceResults | null>(null)
  const [rawData, setRawData] = useState<TraceResults | null>(null)
  const [tracedMac, setTracedMac] = useState("")
  const inputRef = useRef<HTMLInputElement>(null)
  const prevRefreshKey = useRef(refreshKey)

  const normalizedSearch = normalizeMac(macInput)
  const isValidInput = normalizedSearch.length >= 2 && /^[0-9a-f]+$/.test(normalizedSearch)

  const runTrace = useCallback(async (mac: string) => {
    const normalized = normalizeMac(mac)
    if (normalized.length < 2) return

    setTracing(true)
    setTracedMac(mac)

    try {
      const promises = TRACE_CARDS.map((card) =>
        api.executeCommand(deviceId, card.command, true).catch(() => ({ success: false, data: [] }))
      )

      const responses = await Promise.all(promises)

      const newResults: TraceResults = {}
      TRACE_CARDS.forEach((card, idx) => {
        const resp = responses[idx]
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const allData: any[] = resp.success && Array.isArray(resp.data) ? resp.data : []
        newResults[card.id] = allData
      })

      setRawData(newResults)

      // MAC-based filtering
      const filteredResults: TraceResults = {}

      // Direct MAC match cards
      for (const cardId of ["arp", "dhcp", "bridge-fdb", "interfaces"]) {
        filteredResults[cardId] = newResults[cardId].filter((row) => matchesMac(row, normalized))
      }

      // Cross-reference: collect all interface names associated with this MAC
      const matchedInterfaces = new Set<string>()

      // From bridge FDB: the port where MAC was learned + the bridge itself
      for (const row of filteredResults["bridge-fdb"]) {
        if (row["on-interface"]) matchedInterfaces.add(row["on-interface"])
        if (row["bridge"]) matchedInterfaces.add(row["bridge"])
      }
      // From ARP: the interface where MAC was seen
      for (const row of filteredResults["arp"]) {
        if (row["interface"]) matchedInterfaces.add(row["interface"])
      }
      // From interfaces: matched by MAC address
      for (const row of filteredResults["interfaces"]) {
        if (row["name"]) matchedInterfaces.add(row["name"])
      }

      // Filter bridge ports by matched interfaces
      filteredResults["bridge-ports"] = matchedInterfaces.size > 0
        ? newResults["bridge-ports"].filter((row) =>
            matchedInterfaces.has(row["interface"]) || matchedInterfaces.has(row["bridge"])
          )
        : []

      // Helper: check if any matched interface appears in a comma-separated list
      const listContainsMatchedIface = (list: string) => {
        const items = list.split(",").map((s) => s.trim())
        return items.some((item) => matchedInterfaces.has(item))
      }

      // Filter bridge VLANs by matched interfaces in tagged/untagged lists
      filteredResults["bridge-vlans"] = matchedInterfaces.size > 0
        ? newResults["bridge-vlans"].filter((row) => {
            const tagged = row["tagged"] || ""
            const untagged = row["untagged"] || ""
            const bridge = row["bridge"] || ""
            return matchedInterfaces.has(bridge) ||
              listContainsMatchedIface(tagged) ||
              listContainsMatchedIface(untagged)
          })
        : []

      // Filter logs by MAC string
      filteredResults["logs"] = newResults["logs"].filter((row) => matchesMac(row, normalized))

      setResults(filteredResults)
    } catch {
      // Individual card errors handled above via .catch()
    } finally {
      setTracing(false)
    }
  }, [deviceId])

  // Re-run trace on refreshKey change if already traced
  useEffect(() => {
    if (prevRefreshKey.current !== refreshKey && results && tracedMac) {
      prevRefreshKey.current = refreshKey
      runTrace(tracedMac)
    }
  }, [refreshKey, results, tracedMac, runTrace])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (isValidInput) {
      runTrace(macInput)
    }
  }

  const totalMatches = results
    ? Object.values(results).reduce((sum, arr) => sum + arr.length, 0)
    : 0

  // Fuzzy MAC variations — scan raw data for +/-1 byte neighbors
  const fuzzyMatches = useMemo(() => {
    if (!rawData || !tracedMac) return []
    const normalized = normalizeMac(tracedMac)
    if (normalized.length < 4) return [] // need at least 2 bytes for meaningful variations

    const variations = generateMacVariations(normalized)
    const macSources = ["arp", "dhcp", "bridge-fdb", "interfaces"] as const
    const cardTitles: Record<string, string> = {
      "arp": "ARP Table",
      "dhcp": "DHCP Leases",
      "bridge-fdb": "Bridge FDB",
      "interfaces": "Interfaces",
    }

    const matches: FuzzyMatch[] = []
    const seen = new Set<string>() // dedupe by mac+source

    for (const variant of variations) {
      for (const sourceId of macSources) {
        const rows = rawData[sourceId] || []
        for (const row of rows) {
          const rowMacs = extractMacs(row)
          for (const rowMac of rowMacs) {
            if (rowMac.includes(variant) && !rowMac.includes(normalized)) {
              const key = `${rowMac}:${sourceId}`
              if (!seen.has(key)) {
                seen.add(key)
                matches.push({
                  mac: rowMac,
                  variation: variant,
                  source: cardTitles[sourceId] || sourceId,
                  row,
                })
              }
            }
          }
        }
      }
    }
    return matches
  }, [rawData, tracedMac])

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">MAC Address Trace</h2>
          <p className="text-sm text-muted-foreground">Search across ARP, DHCP, bridge tables, interfaces, VLANs, and logs</p>
        </div>
        {results && (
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
            placeholder="Enter MAC address (e.g. AA:BB:CC:DD:EE:FF)"
            className="w-full pl-10 pr-4 py-2.5 bg-card border border-border rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground/20 font-mono"
            disabled={tracing}
          />
        </div>
        <Button type="submit" disabled={!isValidInput || tracing} size="default">
          {tracing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Search className="h-4 w-4 mr-2" />}
          Trace
        </Button>
      </form>

      {/* Results */}
      {tracing && !results && (
        <div className="flex items-center justify-center h-48 bg-card rounded-lg">
          <div className="flex flex-col items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-foreground" />
            <p className="text-sm text-muted-foreground">Querying 7 data sources...</p>
          </div>
        </div>
      )}

      {results && (
        <>
          {/* Summary */}
          <div className="flex items-center gap-3 text-sm">
            <span className="text-muted-foreground">
              Traced <code className="bg-secondary px-1.5 py-0.5 rounded font-mono text-foreground">{tracedMac}</code>
            </span>
            <Badge variant="secondary">{totalMatches} total match{totalMatches !== 1 ? "es" : ""}</Badge>
          </div>

          {/* Result Cards */}
          <div className="flex flex-col gap-3">
            {TRACE_CARDS.map((card) => {
              const data = results[card.id] || []
              return (
                <TraceResultCard
                  key={card.id}
                  title={card.title}
                  icon={card.icon}
                  columns={card.columns}
                  data={data}
                />
              )
            })}
          </div>

          {/* Fuzzy MAC Variations */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-border">
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
                <Shuffle className="h-4 w-4 text-foreground" />
              </div>
              <div className="flex-1">
                <h3 className="font-medium text-foreground">Nearby MACs</h3>
                <p className="text-xs text-muted-foreground">Devices with +/-1 byte variation — useful for multi-interface devices</p>
              </div>
              <Badge variant={fuzzyMatches.length > 0 ? "default" : "secondary"}>
                {fuzzyMatches.length}
              </Badge>
            </div>

            {fuzzyMatches.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm text-muted-foreground">No nearby MAC variations found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="text-muted-foreground text-sm border-b border-border">
                      <th className="p-3 text-left font-medium">MAC Address</th>
                      <th className="p-3 text-left font-medium">Variation</th>
                      <th className="p-3 text-left font-medium">Source</th>
                      <th className="p-3 text-left font-medium">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {fuzzyMatches.map((match, idx) => {
                      // Format the raw MAC for display
                      const displayMac = match.mac.replace(/(.{2})(?=.)/g, "$1:")
                      const detail = match.row["address"] || match.row["host-name"] || match.row["name"] || match.row["on-interface"] || "-"
                      return (
                        <tr
                          key={idx}
                          className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                        >
                          <td className="p-3">
                            <code className="text-sm text-foreground font-mono">{displayMac}</code>
                          </td>
                          <td className="p-3">
                            <code className="text-xs text-muted-foreground font-mono">{match.variation.replace(/(.{2})(?=.)/g, "$1:")}</code>
                          </td>
                          <td className="p-3">
                            <span className="text-sm text-muted-foreground">{match.source}</span>
                          </td>
                          <td className="p-3">
                            <span className="text-sm text-foreground font-mono">{detail}</span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

interface TraceResultCardProps {
  title: string
  icon: React.ElementType
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  columns: { key: string; label: string; render?: (val: any, row: any) => React.ReactNode }[]
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any[]
}

function TraceResultCard({ title, icon: Icon, columns, data }: TraceResultCardProps) {
  return (
    <div className="bg-card rounded-lg overflow-hidden">
      <div className="flex items-center gap-3 p-4 border-b border-border">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-secondary/50">
          <Icon className="h-4 w-4 text-foreground" />
        </div>
        <h3 className="font-medium text-foreground flex-1">{title}</h3>
        <Badge variant={data.length > 0 ? "default" : "secondary"}>
          {data.length}
        </Badge>
      </div>

      {data.length === 0 ? (
        <div className="p-6 text-center">
          <p className="text-sm text-muted-foreground">No matches found</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                {columns.map((col) => (
                  <th key={col.key} className="p-3 text-left font-medium">{col.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.map((row, idx) => (
                <tr
                  key={idx}
                  className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                >
                  {columns.map((col) => (
                    <td key={col.key} className="p-3">
                      {col.render ? (
                        col.render(row[col.key], row)
                      ) : (
                        <span className="text-sm text-foreground font-mono">
                          {row[col.key] ?? "-"}
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
