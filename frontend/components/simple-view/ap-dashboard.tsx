"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ApClientsChart } from "@/components/simple-view/ap-clients-chart"
import { ApWifiHealth } from "@/components/simple-view/ap-wifi-health"
import {
  Loader2, Wifi, WifiOff, Globe, Users, Cpu, Activity, Lock, Unlock, Shield,
  ArrowUpCircle, Terminal as TerminalIcon, SlidersHorizontal, Thermometer, Clock,
} from "lucide-react"
import {
  api, type Device, type WifiSummary, type WifiInterface, type WifiClient, type FirmwareCheckResponse,
} from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { SectionError } from "@/components/section-error"
import { MacAddress } from "@/components/mac-address"
import { roleLabel } from "@/lib/device-roles"
import { circuitShort } from "@/components/kea/relay-ports"

/**
 * Simplified, consumer-style dashboard for access points and CPEs.
 * One screen: is it up, is the uplink healthy, what WiFi is it serving, who is connected.
 * Everything here is read-only; the Advanced view holds the full RouterOS sections.
 */

interface ApDashboardProps {
  device: Device
  refreshKey?: number
  onOpenAdvanced: (section?: string) => void
}

interface SystemResource {
  uptime?: string
  version?: string
  cpu_load?: string
  free_memory?: string
  total_memory?: string
  free_hdd_space?: string
  total_hdd_space?: string
  board_name?: string
}

interface DhcpLease {
  address?: string
  mac_address?: string
  host_name?: string
  status?: string
}

interface HealthRow {
  name?: string
  value?: string
  type?: string
  temperature?: string
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function bandShort(band: string | null): string {
  if (!band) return "-"
  if (band.startsWith("2ghz")) return "2.4 GHz"
  if (band.startsWith("5ghz")) return "5 GHz"
  if (band.startsWith("6ghz")) return "6 GHz"
  return band
}

function channelFreq(channel: string | null): string | null {
  if (!channel) return null
  const [freq] = channel.split("/")
  return freq ? `${freq} MHz` : null
}

const AUTH_LABELS: Record<string, string> = {
  "wpa-psk": "WPA", "wpa2-psk": "WPA2", "wpa3-psk": "WPA3",
  "wpa-eap": "WPA-EAP", "wpa2-eap": "WPA2-EAP", "wpa3-eap": "WPA3-EAP", owe: "OWE",
}

function securityLabel(iface: WifiInterface): string {
  const t = iface.security.authentication_types
  return t.length === 0 ? "Open network" : t.map((x) => AUTH_LABELS[x] ?? x.toUpperCase()).join(" / ")
}

/** 0–4 bars from dBm */
function signalBars(signal: number | null): number {
  if (signal === null) return 0
  if (signal >= -55) return 4
  if (signal >= -65) return 3
  if (signal >= -75) return 2
  if (signal >= -85) return 1
  return 0
}

function signalTone(bars: number): string {
  if (bars >= 3) return "bg-emerald-500"
  if (bars === 2) return "bg-yellow-500"
  return "bg-red-500"
}

function SignalBars({ signal }: { signal: number | null }) {
  const bars = signalBars(signal)
  const tone = signalTone(bars)
  return (
    <span className="inline-flex items-end gap-0.5 h-4" title={signal !== null ? `${signal} dBm` : "unknown"}>
      {[1, 2, 3, 4].map((i) => (
        <span
          key={i}
          className={`w-1 rounded-sm ${i <= bars ? tone : "bg-border"}`}
          style={{ height: `${i * 25}%` }}
        />
      ))}
    </span>
  )
}

function pct(free?: string, total?: string): number | null {
  const f = Number(free), t = Number(total)
  if (!t || Number.isNaN(f) || Number.isNaN(t)) return null
  return Math.round(((t - f) / t) * 100)
}

function fmtBytes(n?: string): string {
  const v = Number(n)
  if (!v || Number.isNaN(v)) return "-"
  if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toFixed(1)} GB`
  if (v >= 1024 ** 2) return `${Math.round(v / 1024 ** 2)} MB`
  return `${Math.round(v / 1024)} KB`
}

function normMac(mac: string | null | undefined): string {
  return (mac ?? "").toUpperCase()
}

// ---------------------------------------------------------------------------
// building blocks
// ---------------------------------------------------------------------------

function Card({ title, icon: Icon, action, children, className = "" }: {
  title: string
  icon: React.ElementType
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={`bg-card rounded-xl p-5 flex flex-col gap-4 ${className}`}>
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-medium text-foreground">{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function Tile({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: "default" | "ok" | "warn" | "bad" }) {
  const toneClass = tone === "ok" ? "text-emerald-500" : tone === "warn" ? "text-yellow-500" : tone === "bad" ? "text-red-500" : "text-foreground"
  return (
    <div className="bg-card rounded-xl p-5">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold mt-1 ${toneClass}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1 truncate">{sub}</div>}
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm text-foreground text-right truncate">{value}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// dashboard
// ---------------------------------------------------------------------------

// Stable reference so the health card does not recompute while the summary is still loading
const EMPTY_CLIENTS: WifiClient[] = []

export function ApDashboard({ device, refreshKey, onOpenAdvanced }: ApDashboardProps) {
  const [wifi, setWifi] = useState<WifiSummary | null>(null)
  const [resource, setResource] = useState<SystemResource | null>(null)
  const [leases, setLeases] = useState<DhcpLease[]>([])
  const [health, setHealth] = useState<HealthRow[]>([])
  const [firmware, setFirmware] = useState<FirmwareCheckResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAll = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [wifiRes, resRes, leaseRes, healthRes] = await Promise.all([
        api.getWifiSummary(device.id),
        api.executeCommand(device.id, "/system/resource/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(device.id, "/ip/dhcp-server/lease/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(device.id, "/system/health/print").catch(() => ({ success: false, data: [] })),
      ])
      if (!wifiRes.success) {
        setError(wifiRes.error || "Failed to load WiFi data")
      }
      setWifi(wifiRes)
      const res = resRes.success && resRes.data?.[0] ? (resRes.data[0] as SystemResource) : null
      setResource(res)
      setLeases(leaseRes.success && leaseRes.data ? (leaseRes.data as DhcpLease[]) : [])
      setHealth(healthRes.success && healthRes.data ? (healthRes.data as HealthRow[]) : [])
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load device data")
    } finally {
      setLoading(false)
    }
  }, [device.id])

  // Firmware check only needs to happen when the version changes
  useEffect(() => {
    const version = resource?.version?.split(" ")[0] || device.version
    if (!version) return
    let cancelled = false
    api.checkFirmwareUpdate(version)
      .then((r) => { if (!cancelled) setFirmware(r) })
      .catch(() => { /* non-critical */ })
    return () => { cancelled = true }
  }, [resource?.version, device.version])

  useAutoRefresh({ interval: 10000, onRefresh: () => fetchAll(false) })
  useEffect(() => { fetchAll(true) }, [fetchAll])
  useEffect(() => { if (refreshKey && refreshKey > 0) fetchAll(false) }, [refreshKey, fetchAll])

  // Join wifi clients with the AP's own DHCP leases to show IP + hostname
  const leaseByMac = useMemo(() => {
    const m = new Map<string, DhcpLease>()
    for (const l of leases) if (l.mac_address) m.set(normMac(l.mac_address), l)
    return m
  }, [leases])

  const networks = useMemo(() => {
    // Group radios by SSID so "Community WiFi" shows once with its bands underneath
    const groups = new Map<string, WifiInterface[]>()
    for (const i of wifi?.interfaces ?? []) {
      const key = i.ssid || `(${i.name})`
      groups.set(key, [...(groups.get(key) ?? []), i])
    }
    return Array.from(groups.entries())
  }, [wifi])

  const clientsByInterface = useMemo(() => {
    const c: Record<string, number> = {}
    for (const cl of wifi?.clients ?? []) if (cl.interface) c[cl.interface] = (c[cl.interface] ?? 0) + 1
    return c
  }, [wifi])

  const sortedClients = useMemo(
    () => [...(wifi?.clients ?? [])].sort((a, b) => (b.signal ?? -999) - (a.signal ?? -999)),
    [wifi],
  )

  const temperature = useMemo(() => {
    for (const h of health) {
      if (h.temperature) return `${h.temperature} °C`
      if (h.name === "temperature" && h.value) return `${h.value} °C`
    }
    return null
  }, [health])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-xl">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error && !wifi?.success) {
    return <SectionError error={error} onRetry={() => fetchAll(true)} />
  }

  const radios = wifi?.interfaces ?? []
  const radiosRunning = radios.filter((r) => r.state === "running").length
  const clientCount = wifi?.clients.length ?? 0
  const uplink = wifi?.uplink ?? null
  const uplinkOk = uplink?.status === "bound" && uplink.link_running !== false
  const memUsed = pct(resource?.free_memory, resource?.total_memory)
  const cpu = resource?.cpu_load !== undefined ? Number(resource.cpu_load) : null
  const online = device.status === "online"
  const version = resource?.version?.split(" ")[0] || device.version
  // "Good" means reachable, uplink bound (when there is one) and at least one radio broadcasting
  const uplinkProblem = uplink !== null && !uplinkOk
  const radioProblem = radios.length > 0 && radiosRunning === 0
  const healthy = online && !uplinkProblem && !radioProblem
  const heroText = !online
    ? device.status === "offline" ? "Device is offline" : "Status unknown"
    : uplinkProblem ? "Uplink is not connected"
    : radioProblem ? "No radios are broadcasting"
    : "Everything looks good"

  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <section className="bg-card rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className={`h-12 w-12 rounded-full flex items-center justify-center ${healthy ? "bg-emerald-500/10" : online ? "bg-yellow-500/10" : "bg-red-500/10"}`}>
            {healthy ? <Wifi className="h-6 w-6 text-emerald-500" /> : <WifiOff className={`h-6 w-6 ${online ? "text-yellow-500" : "text-red-500"}`} />}
          </div>
          <div>
            <div className="text-lg font-semibold text-foreground">{heroText}</div>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span>{roleLabel(device) ?? "Device"} · {device.board || "Unknown model"}</span>
              {resource?.uptime && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> up {resource.uptime}</span>}
              {version && <span>RouterOS {version}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {firmware?.update_available && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-yellow-500/10 text-yellow-500">
              <ArrowUpCircle className="h-3.5 w-3.5" /> Update available: {firmware.latest_version}
            </span>
          )}
          <button
            type="button"
            onClick={() => onOpenAdvanced("terminal")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-secondary text-foreground hover:bg-secondary/70 transition-colors"
          >
            <TerminalIcon className="h-3.5 w-3.5" /> Terminal
          </button>
          <button
            type="button"
            onClick={() => onOpenAdvanced()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-secondary text-foreground hover:bg-secondary/70 transition-colors"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Advanced
          </button>
        </div>
      </section>

      {/* Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Tile label="Connected devices" value={String(clientCount)} sub={clientCount === 0 ? "nobody connected right now" : `${Object.keys(clientsByInterface).length} radio${Object.keys(clientsByInterface).length === 1 ? "" : "s"} in use`} />
        <Tile
          label="Radios"
          value={`${radiosRunning} / ${radios.length}`}
          sub={radios.length === 0 ? "no radios found" : radiosRunning === radios.length ? "all broadcasting" : radiosRunning === 0 ? "none broadcasting" : "some radios are not running"}
          tone={radios.length === 0 ? "default" : radiosRunning === radios.length ? "ok" : radiosRunning === 0 ? "bad" : "warn"}
        />
        <Tile
          label="Internet uplink"
          value={uplink ? (uplinkOk ? "Connected" : uplink.status ?? "Unknown") : "n/a"}
          sub={uplink?.address ?? undefined}
          tone={!uplink ? "default" : uplinkOk ? "ok" : "bad"}
        />
        <Tile
          label="Load"
          value={cpu !== null && !Number.isNaN(cpu) ? `${cpu}% CPU` : "-"}
          sub={memUsed !== null ? `${memUsed}% memory used` : undefined}
          tone={cpu !== null && cpu >= 90 ? "bad" : cpu !== null && cpu >= 70 ? "warn" : "default"}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* WiFi networks */}
        <Card title="WiFi networks" icon={Wifi} className="lg:col-span-2" action={
          <button type="button" onClick={() => onOpenAdvanced("wireless")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
        }>
          {networks.length === 0 ? (
            <div className="text-sm text-muted-foreground">No wireless networks configured</div>
          ) : (
            <div className="flex flex-col gap-4">
              {networks.map(([ssid, ifaces]) => {
                const first = ifaces[0]
                const isOpen = first.security.authentication_types.length === 0
                return (
                  <div key={ssid} className="flex flex-col gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-base font-semibold text-foreground">{ssid}</span>
                      <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                        {isOpen ? <Unlock className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                        {securityLabel(first)}
                      </span>
                      {first.client_isolation && (
                        <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-secondary text-muted-foreground">
                          <Shield className="h-3 w-3" /> devices isolated
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {ifaces.map((i) => {
                        const running = i.state === "running"
                        return (
                          <div key={i.name} className="flex items-center justify-between gap-3 rounded-lg bg-secondary/50 px-3 py-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className={`h-2 w-2 rounded-full shrink-0 ${i.disabled ? "bg-border" : running ? "bg-emerald-500" : "bg-red-500"}`} />
                              <div className="min-w-0">
                                <div className="text-sm text-foreground">{bandShort(i.band)} <span className="text-muted-foreground">· {i.name}</span></div>
                                <div className="text-xs text-muted-foreground truncate">
                                  {i.disabled ? "disabled" : running ? `${channelFreq(i.channel) ?? "channel auto"}${i.width ? ` · ${i.width}` : ""}${i.tx_power !== null ? ` · ${i.tx_power} dBm` : ""}` : i.state ?? "not running"}
                                </div>
                              </div>
                            </div>
                            <div className="text-sm text-foreground whitespace-nowrap inline-flex items-center gap-1">
                              <Users className="h-3.5 w-3.5 text-muted-foreground" />
                              {i.registered_peers ?? clientsByInterface[i.name] ?? 0}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* Uplink */}
        <Card title="Internet uplink" icon={Globe} action={
          <button type="button" onClick={() => onOpenAdvanced("ip-dhcp-client")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
        }>
          {!uplink ? (
            <div className="text-sm text-muted-foreground">No DHCP client configured — uplink is static or unknown</div>
          ) : (
            <div>
              <Row label="Status" value={<span className={uplinkOk ? "text-emerald-500" : "text-red-500"}>{uplinkOk ? "Connected" : uplink.status ?? "unknown"}</span>} />
              <Row label="Port" value={<>{uplink.interface ?? "-"}{uplink.link_running === false && <span className="text-red-500"> · link down</span>}</>} />
              <Row label="IP address" value={<code className="text-xs">{uplink.address ?? "-"}</code>} />
              <Row label="Gateway" value={<code className="text-xs">{uplink.gateway ?? "-"}</code>} />
              <Row label="DHCP server" value={<code className="text-xs">{uplink.dhcp_server ?? "-"}</code>} />
              <Row label="Lease renews in" value={uplink.expires_after ?? "-"} />
            </div>
          )}
        </Card>
      </div>

      {/* Signal quality of the connected devices right now */}
      <ApWifiHealth clients={wifi?.clients ?? EMPTY_CLIENTS} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Connected devices */}
        <Card title={`Connected devices (${clientCount})`} icon={Users} className="lg:col-span-2" action={
          <button type="button" onClick={() => onOpenAdvanced("wireless")} className="text-xs text-muted-foreground hover:text-foreground">All details</button>
        }>
          {sortedClients.length === 0 ? (
            <div className="text-sm text-muted-foreground py-6 text-center">No devices connected</div>
          ) : (
            <div className="flex flex-col">
              {sortedClients.map((c: WifiClient, idx) => {
                // Kea lease (community WiFi: the AP runs no DHCP) first, the AP's own lease table second
                const lease = leaseByMac.get(normMac(c.mac_address))
                const name = c.hostname || lease?.host_name
                const ip = c.ip_address || lease?.address
                return (
                  <div key={`${c.mac_address}-${idx}`} className="flex items-center justify-between gap-4 py-2.5 border-b border-border last:border-0">
                    <div className="flex items-center gap-3 min-w-0">
                      <SignalBars signal={c.signal} />
                      <div className="min-w-0">
                        <div className="text-sm text-foreground truncate flex items-center gap-2">
                          {c.lease_device_id ? (
                            <Link href={`/devices/${c.lease_device_id}`} className="hover:underline" title="This client is a device managed by rosctl">
                              {c.lease_device_name || name || c.mac_address}
                            </Link>
                          ) : (
                            name || (c.mac_address ? <MacAddress mac={c.mac_address} className="text-sm" /> : "Unknown device")
                          )}
                          {c.vendor_class === "mikrotik" && <span className="text-[10px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium">CPE</span>}
                          {c.vendor_class === "randomized" && <span className="text-[10px] px-1 py-0.5 rounded bg-muted text-muted-foreground" title="Privacy (randomized) MAC — vendor unknowable">private MAC</span>}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {name && c.mac_address && <span className="font-mono">{c.mac_address} · </span>}
                          {ip && <span className="font-mono">{ip} · </span>}
                          {c.vendor && !c.lease_device_id && <span>{c.vendor} · </span>}
                          {bandShort(c.band)}{c.interface ? ` · ${c.interface}` : ""}
                          {c.circuit_id && <span title={`DHCP option 82: relay port ${c.circuit_id}`}> · {circuitShort(c.circuit_id)}</span>}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs text-foreground">{c.signal !== null ? `${c.signal} dBm` : "-"}</div>
                      <div className="text-xs text-muted-foreground">{c.uptime ?? ""}</div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </Card>

        {/* Health */}
        <Card title="Device health" icon={Activity} action={
          <button type="button" onClick={() => onOpenAdvanced("system-resources")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
        }>
          <div>
            <Row label="Uptime" value={resource?.uptime ?? "-"} />
            <Row label="CPU" value={<span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5 text-muted-foreground" />{cpu !== null && !Number.isNaN(cpu) ? `${cpu}%` : "-"}</span>} />
            <Row label="Memory" value={memUsed !== null ? `${memUsed}% of ${fmtBytes(resource?.total_memory)}` : "-"} />
            <Row label="Storage" value={resource?.total_hdd_space ? `${fmtBytes(resource.free_hdd_space)} free` : "-"} />
            {temperature && <Row label="Temperature" value={<span className="inline-flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-muted-foreground" />{temperature}</span>} />}
            <Row label="RouterOS" value={firmware?.update_available ? <span className="text-yellow-500">{version} → {firmware.latest_version}</span> : version ?? "-"} />
            <Row label="Management IP" value={<code className="text-xs">{device.host}</code>} />
          </div>
        </Card>
      </div>

      {/* Connected devices over time (WiFi collector samples, every few minutes while online) */}
      <ApClientsChart deviceId={device.id} />
    </div>
  )
}
