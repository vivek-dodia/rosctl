"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import {
  Loader2, Wifi, WifiOff, Search, X, Lock, Unlock, Users, ArrowUpFromLine,
  EyeOff, Shield, Radio, Cable,
} from "lucide-react"
import { api, type WifiSummary, type WifiInterface, type WifiClient } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { SectionError } from "@/components/section-error"
import { MacAddress } from "@/components/mac-address"

interface WirelessSectionProps {
  deviceId: number
  refreshKey?: number
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

/** "5ghz-ax" → "5 GHz ax", "2ghz-n" → "2.4 GHz n" */
function bandLabel(band: string | null): string {
  if (!band) return "-"
  const [freq, proto] = band.split("-")
  const ghz = freq === "2ghz" ? "2.4 GHz" : freq === "5ghz" ? "5 GHz" : freq === "6ghz" ? "6 GHz" : freq
  return proto ? `${ghz} ${proto}` : ghz
}

/** monitor channel "5885/ax/eeeC" → { freq: "5885 MHz", detail: "ax/eeeC" } */
function channelParts(channel: string | null): { freq: string; detail: string } | null {
  if (!channel) return null
  const [freq, ...rest] = channel.split("/")
  return { freq: `${freq} MHz`, detail: rest.join("/") }
}

const AUTH_LABELS: Record<string, string> = {
  "wpa-psk": "WPA", "wpa2-psk": "WPA2", "wpa3-psk": "WPA3",
  "wpa-eap": "WPA-EAP", "wpa2-eap": "WPA2-EAP", "wpa3-eap": "WPA3-EAP",
  "owe": "OWE",
}

function securityLabel(iface: WifiInterface): string {
  const types = iface.security.authentication_types
  if (types.length === 0) return "Open"
  return types.map((t) => AUTH_LABELS[t] ?? t.toUpperCase()).join(" / ")
}

/** dBm → tailwind text color using the project status palette */
function signalClass(signal: number | null): string {
  if (signal === null) return "text-muted-foreground"
  if (signal >= -65) return "text-emerald-500"
  if (signal >= -75) return "text-yellow-500"
  return "text-red-500"
}

function radioState(iface: WifiInterface): { label: string; tone: "ok" | "warn" | "bad" | "muted" } {
  if (iface.disabled) return { label: "disabled", tone: "muted" }
  if (iface.state === "running") return { label: "running", tone: "ok" }
  if (iface.state) return { label: iface.state, tone: "warn" }
  if (iface.inactive === true) return { label: "inactive", tone: "bad" }
  return { label: "unknown", tone: "muted" }
}

const TONE_CLASSES = {
  ok: "bg-emerald-500/10 text-emerald-500",
  warn: "bg-yellow-500/10 text-yellow-500",
  bad: "bg-red-500/10 text-red-500",
  muted: "bg-secondary text-muted-foreground",
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-sm font-medium text-foreground truncate">{value}</div>
      {sub && <div className="text-xs text-muted-foreground truncate">{sub}</div>}
    </div>
  )
}

function RadioCard({ iface, clientCount }: { iface: WifiInterface; clientCount: number }) {
  const state = radioState(iface)
  const ch = channelParts(iface.channel)
  const peers = iface.registered_peers ?? clientCount
  const isOpen = iface.security.authentication_types.length === 0

  return (
    <div className={`bg-card rounded-lg p-4 flex flex-col gap-3 ${iface.disabled ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {state.tone === "ok" ? <Wifi className="h-4 w-4 text-foreground shrink-0" /> : <WifiOff className="h-4 w-4 text-muted-foreground shrink-0" />}
          <span className="text-sm font-medium text-foreground truncate">{iface.name}</span>
          {!iface.master && iface.master_interface && (
            <span className="text-xs text-muted-foreground truncate">on {iface.master_interface}</span>
          )}
        </div>
        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap ${TONE_CLASSES[state.tone]}`}>
          {state.label}
        </span>
      </div>

      <div className="flex items-center gap-2 min-w-0">
        <span className="text-lg font-semibold text-foreground truncate">{iface.ssid || <span className="text-muted-foreground font-normal">no SSID</span>}</span>
        {iface.hide_ssid && <EyeOff className="h-4 w-4 text-muted-foreground shrink-0" />}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Band" value={bandLabel(iface.band)} sub={iface.width ?? undefined} />
        <Stat
          label="Channel"
          value={ch ? ch.freq : iface.frequency ? `${iface.frequency} MHz` : "auto"}
          sub={ch ? ch.detail : iface.channel === null && iface.state === null ? "live state n/a" : undefined}
        />
        <Stat label="TX power" value={iface.tx_power !== null ? `${iface.tx_power} dBm` : "-"} />
        <Stat
          label="Clients"
          value={String(peers)}
          sub={iface.authorized_peers !== null ? `${iface.authorized_peers} authorized` : undefined}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary text-muted-foreground">
          {isOpen ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
          {securityLabel(iface)}
          {iface.security.passphrase_set && isOpen && <span title="A passphrase is configured but no authentication type is set">· passphrase set</span>}
        </span>
        {iface.client_isolation && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary text-muted-foreground">
            <Shield className="h-3 w-3" /> client isolation
          </span>
        )}
        {iface.mode && iface.mode !== "ap" && (
          <span className="px-2 py-0.5 rounded bg-secondary text-muted-foreground capitalize">{iface.mode}</span>
        )}
        {iface.comment && <span className="text-muted-foreground truncate">{iface.comment}</span>}
      </div>
    </div>
  )
}

function UplinkCard({ summary }: { summary: WifiSummary }) {
  const up = summary.uplink
  if (!up) return null
  const bound = up.status === "bound"
  return (
    <div className="bg-card rounded-lg p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ArrowUpFromLine className="h-4 w-4 text-foreground" />
          <span className="text-sm font-medium text-foreground">Uplink</span>
        </div>
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${bound ? TONE_CLASSES.ok : TONE_CLASSES.warn}`}>
          <Cable className="h-3 w-3" />
          {up.interface ?? "-"} · {up.status ?? "unknown"}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Stat label="Address" value={up.address ?? "-"} />
        <Stat label="Gateway" value={up.gateway ?? "-"} />
        <Stat label="DHCP server" value={up.dhcp_server ?? "-"} />
        <Stat label="Lease expires" value={up.expires_after ?? "-"} sub={up.link_running === false ? "link down" : undefined} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Section
// ---------------------------------------------------------------------------

export function WirelessSection({ deviceId, refreshKey }: WirelessSectionProps) {
  const [summary, setSummary] = useState<WifiSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.getWifiSummary(deviceId)
      if (result.success) {
        setSummary(result)
      } else {
        setError(result.error || "Failed to fetch WiFi data")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch WiFi data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  useAutoRefresh({ interval: 10000, onRefresh: () => fetchData(false) })

  useEffect(() => { fetchData(true) }, [fetchData])

  useEffect(() => {
    if (refreshKey && refreshKey > 0) fetchData(false)
  }, [refreshKey, fetchData])

  // Masters first, then virtual APs, both in device order
  const orderedInterfaces = useMemo(() => {
    if (!summary) return []
    return [...summary.interfaces].sort((a, b) => Number(b.master) - Number(a.master))
  }, [summary])

  const clientsByInterface = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const c of summary?.clients ?? []) {
      if (c.interface) counts[c.interface] = (counts[c.interface] ?? 0) + 1
    }
    return counts
  }, [summary])

  const filteredClients = useMemo(() => {
    const clients = summary?.clients ?? []
    if (!searchQuery) return clients
    const q = searchQuery.toLowerCase()
    return clients.filter((c) =>
      c.mac_address?.toLowerCase().includes(q) ||
      c.ssid?.toLowerCase().includes(q) ||
      c.interface?.toLowerCase().includes(q) ||
      c.comment?.toLowerCase().includes(q)
    )
  }, [summary, searchQuery])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return <SectionError error={error} onRetry={() => fetchData(true)} />
  }

  if (!summary || summary.package === "none") {
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-foreground">WiFi</h2>
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          No wireless interfaces found on this device
        </div>
      </div>
    )
  }

  const totalClients = summary.clients.length

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">WiFi</h2>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">
          <Radio className="h-3 w-3" />
          {summary.package === "wifi" ? "wifi (RouterOS 7)" : "legacy wireless"}
        </span>
        {summary.capsman_enabled !== null && (
          <span className="px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">
            CAPsMAN {summary.capsman_enabled ? "enabled" : "off"}
          </span>
        )}
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs bg-secondary text-muted-foreground">
          <Users className="h-3 w-3" />
          {totalClients} {totalClients === 1 ? "client" : "clients"}
        </span>
        {!summary.monitor_available && (
          <span className="text-xs text-muted-foreground">live radio state unavailable</span>
        )}
        <div className="relative max-w-xs ml-auto">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search clients..."
            className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
          />
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Radios */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {orderedInterfaces.map((iface) => (
          <RadioCard key={iface.name} iface={iface} clientCount={clientsByInterface[iface.name] ?? 0} />
        ))}
      </div>

      <UplinkCard summary={summary} />

      {/* Clients */}
      <div className="bg-card rounded-lg overflow-hidden">
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="text-sm font-medium text-foreground">
            Clients ({filteredClients.length}{searchQuery && ` of ${totalClients}`})
          </h3>
        </div>
        {filteredClients.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">
            {searchQuery ? `No clients match "${searchQuery}"` : "No clients connected"}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Client</th>
                  <th className="p-4 text-left font-medium">SSID / Radio</th>
                  <th className="p-4 text-left font-medium">Signal</th>
                  <th className="p-4 text-left font-medium">Band</th>
                  <th className="p-4 text-left font-medium">TX / RX</th>
                  <th className="p-4 text-left font-medium">Uptime</th>
                  <th className="p-4 text-left font-medium">Auth</th>
                </tr>
              </thead>
              <tbody>
                {filteredClients.map((c: WifiClient, idx) => (
                  <tr key={`${c.mac_address}-${idx}`} className="border-b border-border last:border-0 hover:bg-secondary transition-colors">
                    <td className="p-4">
                      {c.mac_address ? <MacAddress mac={c.mac_address} className="text-sm" /> : <span className="text-sm text-muted-foreground">-</span>}
                      {c.comment && <div className="text-xs text-muted-foreground">{c.comment}</div>}
                    </td>
                    <td className="p-4">
                      <div className="text-sm text-foreground">{c.ssid || "-"}</div>
                      <div className="text-xs text-muted-foreground">{c.interface || "-"}</div>
                    </td>
                    <td className="p-4">
                      <span className={`text-sm font-medium ${signalClass(c.signal)}`}>
                        {c.signal !== null ? `${c.signal} dBm` : "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{bandLabel(c.band)}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{c.tx_rate || "-"} / {c.rx_rate || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{c.uptime || "-"}</span>
                    </td>
                    <td className="p-4">
                      {c.authorized === null ? (
                        <span className="text-sm text-muted-foreground">{c.auth_type || "-"}</span>
                      ) : (
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${c.authorized ? TONE_CLASSES.ok : TONE_CLASSES.warn}`}>
                          {c.authorized ? "authorized" : "pending"}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
