"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { formatDistanceToNow } from "date-fns"
import {
  Loader2, Signal, SignalZero, Activity, Clock, Cpu, Thermometer, Zap, RefreshCw, Network, Route, Gauge,
  Shield, ArrowUpCircle, Terminal as TerminalIcon, SlidersHorizontal, Waypoints, AlertTriangle,
} from "lucide-react"
import {
  api, type Device, type FirmwareCheckResponse, type LteModem, type OobInterfaceUsage, type OobSummary,
  type RomonPeer, type WireguardTunnel,
} from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { roleLabel } from "@/lib/device-roles"
import {
  LTE_QUALITY_LABEL, LTE_THRESHOLDS, PEER_STATE_LABEL, UPLINK_ROLE_TEXT,
  formatAge, formatBytes, lteHealth, metricPercent, metricQuality, peerState, tunnelState, uplinkRole,
  type LteMetric, type LteQuality, type PeerState, type TunnelState,
} from "@/lib/lte-health"
import { cn } from "@/lib/utils"

/**
 * Simple view for out-of-band (LTE) boxes. One screen answers: is LTE up and healthy, is the
 * management tunnel alive, can it still see its RoMON neighbours, and how much of the SIM's
 * data has gone this month. Read-only; the Advanced view holds the full RouterOS sections.
 *
 * The device is usually reached over its metered link, so this page refreshes once a minute
 * rather than every few seconds like the other dashboards.
 */

const REFRESH_INTERVAL_MS = 60_000

interface SystemResource {
  uptime?: string
  version?: string
  cpu_load?: string
  free_memory?: string
  total_memory?: string
  board_name?: string
}

interface HealthRow {
  name?: string
  value?: string
  temperature?: string
  voltage?: string
}

// ---------------------------------------------------------------------------
// small pieces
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
      <header className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
          <h2 className="text-sm font-medium text-foreground truncate">{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

type Tone = "default" | "ok" | "warn" | "bad"
const TONE_TEXT: Record<Tone, string> = {
  default: "text-foreground", ok: "text-emerald-500", warn: "text-yellow-500", bad: "text-red-500",
}

function Tile({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: Tone }) {
  return (
    <div className="bg-card rounded-xl p-5 min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold mt-1 truncate ${TONE_TEXT[tone]}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1 truncate" title={sub}>{sub}</div>}
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border last:border-0">
      <span className="text-sm text-muted-foreground shrink-0">{label}</span>
      <span className="text-sm text-foreground text-right truncate">{value}</span>
    </div>
  )
}

const QUALITY_TONE: Record<LteQuality, Tone> = { excellent: "ok", good: "ok", fair: "warn", poor: "bad" }
const QUALITY_BAR: Record<LteQuality, string> = {
  excellent: "bg-emerald-500", good: "bg-lime-500", fair: "bg-amber-500", poor: "bg-red-500",
}
const METRIC_LABEL: Record<LteMetric, { name: string; hint: string }> = {
  rsrp: { name: "RSRP", hint: "Signal strength from the tower. The main coverage figure." },
  rsrq: { name: "RSRQ", hint: "Signal quality: how much of what is received is the serving cell." },
  sinr: { name: "SINR", hint: "Signal against interference and noise. Drives the achievable speed." },
}

function SignalMeter({ metric, value }: { metric: LteMetric; value: number | null }) {
  const quality = metricQuality(metric, value)
  const unit = LTE_THRESHOLDS[metric].unit
  return (
    <div title={METRIC_LABEL[metric].hint}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs text-muted-foreground">{METRIC_LABEL[metric].name}</span>
        <span className="text-sm tabular-nums text-foreground">
          {value === null ? "-" : `${value} ${unit}`}
          {quality && <span className={cn("ml-2 text-xs", TONE_TEXT[QUALITY_TONE[quality]])}>{LTE_QUALITY_LABEL[quality]}</span>}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 w-full rounded-full bg-muted overflow-hidden">
        {quality && <div className={cn("h-full rounded-full", QUALITY_BAR[quality])} style={{ width: `${Math.max(4, metricPercent(metric, value))}%` }} />}
      </div>
    </div>
  )
}

const PEER_TONE: Record<PeerState, string> = {
  up: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  idle: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  stale: "bg-red-500/15 text-red-600 dark:text-red-400",
  never: "bg-red-500/15 text-red-600 dark:text-red-400",
  disabled: "bg-muted text-muted-foreground",
}
const TUNNEL_TEXT: Record<TunnelState, { label: string; tone: Tone }> = {
  up: { label: "Up", tone: "ok" },
  degraded: { label: "Degraded", tone: "warn" },
  down: { label: "Down", tone: "bad" },
  disabled: { label: "Disabled", tone: "default" },
  none: { label: "n/a", tone: "default" },
}

/** Daily totals for the month as plain bars: one column per day that has data. */
function UsageBars({ usage }: { usage: OobInterfaceUsage }) {
  const peak = usage.days.reduce((m, d) => Math.max(m, d.rx_bytes + d.tx_bytes), 0)
  if (usage.days.length === 0 || peak === 0) return null
  return (
    <div className="flex items-end gap-1 h-16" role="img" aria-label={`Daily usage on ${usage.interface}`}>
      {usage.days.map((d) => {
        const total = d.rx_bytes + d.tx_bytes
        return (
          <div
            key={d.day}
            className="flex-1 max-w-6 rounded-sm bg-blue-500/70 hover:bg-blue-500 transition-colors"
            style={{ height: `${Math.max(3, (total / peak) * 100)}%` }}
            title={`${d.day}: ${formatBytes(total)} (${formatBytes(d.rx_bytes)} down, ${formatBytes(d.tx_bytes)} up)`}
          />
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// view (pure: everything comes in through props)
// ---------------------------------------------------------------------------

export interface OobDashboardViewProps {
  device: Pick<Device, "id" | "status" | "board" | "version" | "host" | "device_role">
  summary: OobSummary
  peers: RomonPeer[]
  peersDiscoveredAt: string | null
  resource: SystemResource | null
  health: HealthRow[]
  firmware: FirmwareCheckResponse | null
  discovering?: boolean
  discoverError?: string | null
  onDiscover?: () => void
  onOpenAdvanced: (section?: string) => void
}

export function OobDashboardView({
  device, summary, peers, peersDiscoveredAt, resource, health, firmware,
  discovering = false, discoverError = null, onDiscover, onOpenAdvanced,
}: OobDashboardViewProps) {
  const modem: LteModem | null = summary.modems.find((m) => !m.disabled) ?? summary.modems[0] ?? null
  const lte = lteHealth(modem)
  const tunnels = summary.tunnels
  const tunnelStates = tunnels.map((t) => tunnelState(t))
  const tunnelOverall: TunnelState =
    tunnels.length === 0 ? "none"
    : tunnelStates.every((s) => s === "up") ? "up"
    : tunnelStates.some((s) => s === "up" || s === "degraded") ? "degraded"
    : tunnelStates.every((s) => s === "disabled") ? "disabled" : "down"
  const role = uplinkRole(summary.default_routes)
  const usage = summary.usage
  const lteUsage = usage.interfaces.filter((i) => i.kind === "lte")
  const otherUsage = usage.interfaces.filter((i) => i.kind !== "lte")
  const activePeers = peers.filter((p) => p.is_active)
  const lostPeers = peers.filter((p) => !p.is_active)

  const reachable = summary.success
  const online = device.status === "online"
  const version = resource?.version?.split(" ")[0] || device.version
  const cpu = resource?.cpu_load !== undefined ? Number(resource.cpu_load) : null
  const temperature = health.map((h) => h.temperature ?? (h.name === "temperature" ? h.value : undefined)).find(Boolean)
  const voltage = health.map((h) => h.voltage ?? (h.name === "voltage" ? h.value : undefined)).find(Boolean)

  const tunnelProblem = tunnelOverall === "down" || tunnelOverall === "degraded"
  const healthy = reachable && lte.ok && !tunnelProblem
  const heroText = !reachable
    ? (device.status === "offline" ? "Device is offline" : "Device is not answering")
    : !lte.ok ? lte.summary
    : tunnelOverall === "down" ? "LTE is up, but the WireGuard tunnel is down"
    : tunnelOverall === "degraded" ? "LTE is up, but a WireGuard peer is not responding"
    : lte.summary

  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <section className="bg-card rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className={cn("h-12 w-12 rounded-full flex items-center justify-center shrink-0",
            healthy ? "bg-emerald-500/10" : reachable ? "bg-yellow-500/10" : "bg-red-500/10")}>
            {healthy
              ? <Signal className="h-6 w-6 text-emerald-500" />
              : <SignalZero className={cn("h-6 w-6", reachable ? "text-yellow-500" : "text-red-500")} />}
          </div>
          <div className="min-w-0">
            <div className="text-lg font-semibold text-foreground">{heroText}</div>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span>{roleLabel(device) ?? "Out-of-band"} · {device.board || "Unknown model"}</span>
              {resource?.uptime && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> up {resource.uptime}</span>}
              {version && <span>RouterOS {version}</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {firmware?.update_available && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-yellow-500/10 text-yellow-500">
              <ArrowUpCircle className="h-3.5 w-3.5" /> Update available: {firmware.latest_version}
            </span>
          )}
          <button type="button" onClick={() => onOpenAdvanced("terminal")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-secondary text-foreground hover:bg-secondary/70 transition-colors">
            <TerminalIcon className="h-3.5 w-3.5" /> Terminal
          </button>
          <button type="button" onClick={() => onOpenAdvanced()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-secondary text-foreground hover:bg-secondary/70 transition-colors">
            <SlidersHorizontal className="h-3.5 w-3.5" /> Advanced
          </button>
        </div>
      </section>

      {!reachable && (
        <div className="bg-card rounded-xl p-4 flex items-start gap-3 border border-red-500/30">
          <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
          <div className="text-sm">
            <div className="text-foreground">rosctl could not read this device{online ? "" : " and it is marked " + device.status}.</div>
            <div className="text-muted-foreground mt-0.5">
              {summary.error ?? "No answer from the RouterOS API."} Usage below is from the last stored sample; live LTE and tunnel state is unavailable.
            </div>
          </div>
        </div>
      )}

      {/* Tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Tile
          label="LTE"
          value={!reachable ? "Unknown" : lte.state === "connected" ? "Connected" : lte.state === "roaming" ? "Roaming" : lte.state === "disabled" ? "Disabled" : lte.state === "none" ? "No modem" : lte.state === "unknown" ? "Unknown" : "Down"}
          sub={modem ? [modem.operator, modem.access_technology].filter(Boolean).join(" · ") || undefined : undefined}
          tone={!reachable ? "default" : lte.state === "connected" || lte.state === "roaming" ? "ok" : lte.state === "disabled" || lte.state === "none" || lte.state === "unknown" ? "warn" : "bad"}
        />
        <Tile
          label="Signal"
          value={lte.signal ? LTE_QUALITY_LABEL[lte.signal] : "-"}
          sub={modem?.rsrp != null ? `RSRP ${modem.rsrp} dBm${modem.sinr != null ? ` · SINR ${modem.sinr} dB` : ""}` : undefined}
          tone={lte.signal ? QUALITY_TONE[lte.signal] : "default"}
        />
        <Tile
          label={`LTE data, ${usage.month}`}
          value={usage.collecting_since ? formatBytes(usage.lte_total_bytes) : "-"}
          sub={!usage.collecting_since ? "collection has not started yet"
            : usage.projected_lte_bytes != null ? `on pace for ${formatBytes(usage.projected_lte_bytes)} this month`
            : "not enough data for a projection yet"}
        />
        <Tile
          label="WireGuard"
          value={!reachable ? "Unknown" : TUNNEL_TEXT[tunnelOverall].label}
          sub={tunnels.length === 0 ? (reachable ? "no tunnels configured" : undefined)
            : `${tunnels.length} tunnel${tunnels.length === 1 ? "" : "s"} · ${tunnels.reduce((n, t) => n + t.peers.length, 0)} peer${tunnels.reduce((n, t) => n + t.peers.length, 0) === 1 ? "" : "s"}`}
          tone={!reachable ? "default" : TUNNEL_TEXT[tunnelOverall].tone}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* LTE modem */}
        <Card title={modem ? `LTE modem (${modem.name})` : "LTE modem"} icon={Signal} className="lg:col-span-2" action={
          <button type="button" onClick={() => onOpenAdvanced("interfaces")} className="text-xs text-muted-foreground hover:text-foreground">Interfaces</button>
        }>
          {!modem ? (
            <div className="text-sm text-muted-foreground py-4">
              {reachable ? "This device has no LTE interface." : "Modem state is unavailable while the device cannot be read."}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-4">
              <div className="flex flex-col gap-4">
                <SignalMeter metric="rsrp" value={modem.rsrp} />
                <SignalMeter metric="rsrq" value={modem.rsrq} />
                <SignalMeter metric="sinr" value={modem.sinr} />
                {!modem.monitor_available && <p className="text-xs text-muted-foreground">The modem did not report live signal figures.</p>}
              </div>
              <div>
                <Row label="Registration" value={modem.registration_status ?? modem.status ?? "-"} />
                <Row label="Operator" value={modem.operator ?? "-"} />
                <Row label="Technology" value={modem.access_technology ?? "-"} />
                <Row label="Band" value={<span title={modem.primary_band ?? undefined}>{modem.primary_band?.split(" ")[0] ?? "-"}{modem.ca_band ? ` + ${modem.ca_band.split(" ")[0]}` : ""}</span>} />
                <Row label="Cell" value={modem.cell_id ? <code className="text-xs">{modem.cell_id}{modem.enb_id ? ` (eNB ${modem.enb_id})` : ""}</code> : "-"} />
                <Row label="Session" value={modem.session_uptime ?? "-"} />
                <Row label="IP address" value={modem.ip_address ? <code className="text-xs">{modem.ip_address}</code> : "-"} />
                <Row label="APN" value={modem.apn ?? "-"} />
                {modem.model && <Row label="Modem" value={[modem.manufacturer, modem.model].filter(Boolean).join(" ")} />}
                {modem.imei && <Row label="IMEI" value={<code className="text-xs">{modem.imei}</code>} />}
                {modem.iccid && <Row label="SIM (ICCID)" value={<code className="text-xs">{modem.iccid}</code>} />}
              </div>
            </div>
          )}
        </Card>

        {/* Uplink path */}
        <Card title="Uplink path" icon={Route} action={
          <button type="button" onClick={() => onOpenAdvanced("ip-routes")} className="text-xs text-muted-foreground hover:text-foreground">Routes</button>
        }>
          {!reachable ? (
            <div className="text-sm text-muted-foreground">Unavailable while the device cannot be read.</div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className={cn("text-sm", role === "lte-active" || role === "no-route" ? "text-yellow-500" : "text-foreground")}>{UPLINK_ROLE_TEXT[role]}</p>
              <div>
                {summary.default_routes.map((r, idx) => (
                  <Row
                    key={`${r.interface}-${r.gateway}-${idx}`}
                    label={idx === 0 ? "In use" : `Backup ${idx}`}
                    value={<span>{r.interface ?? r.gateway ?? "?"}{r.via_lte && <span className="ml-1.5 text-[10px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-400 font-medium">LTE</span>}<span className="text-muted-foreground"> · distance {r.distance ?? "?"}</span></span>}
                  />
                ))}
              </div>
              {role === "lte-active" && (
                <p className="text-xs text-muted-foreground">Everything this box sends is being billed against the SIM. Check the wired uplink.</p>
              )}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Data usage */}
        <Card title={`Data used this month (${usage.month})`} icon={Gauge} className="lg:col-span-2">
          {!usage.collecting_since ? (
            <div className="text-sm text-muted-foreground py-2">
              No samples yet. rosctl reads this device&apos;s LTE and WireGuard counters about every 30 minutes and adds up the growth; the first reading only sets the starting point.
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {[...lteUsage, ...otherUsage].map((u) => (
                <div key={u.interface} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-foreground">
                      {u.interface}
                      <span className="ml-2 text-[10px] px-1 py-0.5 rounded bg-muted text-muted-foreground uppercase">{u.kind === "lte" ? "LTE" : "WireGuard"}</span>
                    </span>
                    <span className="text-sm tabular-nums">
                      <span className="text-foreground font-medium">{formatBytes(u.total_bytes)}</span>
                      <span className="text-muted-foreground text-xs"> · {formatBytes(u.rx_bytes)} down · {formatBytes(u.tx_bytes)} up</span>
                    </span>
                  </div>
                  <UsageBars usage={u} />
                </div>
              ))}
              {usage.interfaces.length === 0 && <div className="text-sm text-muted-foreground">Nothing recorded this month yet.</div>}
              <p className="text-xs text-muted-foreground">
                Calendar month in UTC, counted since {usage.collecting_since}.
                {usage.projected_lte_bytes != null && <> At this rate LTE reaches about {formatBytes(usage.projected_lte_bytes)} by month end.</>}
                {otherUsage.length > 0 && <> WireGuard traffic that leaves over LTE is already inside the LTE figure.</>}
                {usage.last_sample_at && <> Last stored sample {formatDistanceToNow(new Date(usage.last_sample_at), { addSuffix: true })}{usage.includes_live ? ", plus traffic since then" : ""}.</>}
              </p>
            </div>
          )}
        </Card>

        {/* WireGuard */}
        <Card title="WireGuard tunnels" icon={Shield} action={
          <button type="button" onClick={() => onOpenAdvanced("vpn-wireguard")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
        }>
          {!reachable ? (
            <div className="text-sm text-muted-foreground">Unavailable while the device cannot be read.</div>
          ) : tunnels.length === 0 ? (
            <div className="text-sm text-muted-foreground">No WireGuard interfaces on this device.</div>
          ) : (
            <div className="flex flex-col gap-4">
              {tunnels.map((t: WireguardTunnel) => (
                <div key={t.name} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-foreground truncate">{t.name}{t.ip_address && <code className="ml-2 text-xs text-muted-foreground">{t.ip_address}</code>}</span>
                    <span className={cn("text-xs", TONE_TEXT[TUNNEL_TEXT[tunnelState(t)].tone])}>{TUNNEL_TEXT[tunnelState(t)].label}</span>
                  </div>
                  {t.peers.length === 0 && <div className="text-xs text-muted-foreground">No peers configured</div>}
                  {t.peers.map((p, idx) => {
                    const state = peerState(p)
                    return (
                      <div key={`${p.name}-${p.endpoint}-${idx}`} className="flex items-center justify-between gap-3 pl-3 border-l border-border">
                        <div className="min-w-0">
                          <div className="text-xs text-foreground truncate">{p.name || p.endpoint || p.allowed_address || `peer ${idx + 1}`}</div>
                          <div className="text-[11px] text-muted-foreground truncate">
                            handshake {formatAge(p.last_handshake_seconds)} · {formatBytes(p.rx_bytes)} down · {formatBytes(p.tx_bytes)} up
                          </div>
                        </div>
                        <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-medium shrink-0", PEER_TONE[state])}>{PEER_STATE_LABEL[state]}</span>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* RoMON neighbours */}
        <Card
          title={`RoMON neighbours (${activePeers.length}${lostPeers.length ? ` up, ${lostPeers.length} missing` : ""})`}
          icon={Waypoints}
          className="lg:col-span-2"
          action={
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => onOpenAdvanced("romon")} className="text-xs text-muted-foreground hover:text-foreground">Open RoMON</button>
              {onDiscover && (
                <button type="button" onClick={onDiscover} disabled={discovering}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-lg bg-secondary text-foreground hover:bg-secondary/70 transition-colors disabled:opacity-60">
                  <RefreshCw className={cn("h-3 w-3", discovering && "animate-spin")} /> {discovering ? "Discovering" : "Discover now"}
                </button>
              )}
            </div>
          }
        >
          {summary.romon_enabled === false && (
            <p className="text-sm text-yellow-500">RoMON is disabled on this device, so it cannot reach its neighbours.</p>
          )}
          {discoverError && <p className="text-sm text-destructive">{discoverError}</p>}
          {peers.length === 0 ? (
            <div className="text-sm text-muted-foreground">
              No neighbours recorded yet. Discovery logs in over SSH and takes a few seconds; run it to see which devices this box can reach.
            </div>
          ) : (
            <div className="flex flex-col">
              {[...activePeers, ...lostPeers].map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={cn("h-2 w-2 rounded-full shrink-0", p.is_active ? "bg-emerald-500" : "bg-red-500")} title={p.is_active ? "Seen in the last discovery" : "Not seen in the last discovery"} />
                    <div className="min-w-0">
                      <div className="text-sm text-foreground truncate">
                        {p.linked_device_id
                          ? <Link href={`/devices/${p.linked_device_id}`} className="hover:underline">{p.linked_device_name || p.identity || p.address}</Link>
                          : (p.identity || p.address)}
                      </div>
                      <div className="text-xs text-muted-foreground truncate">
                        <span className="font-mono">{p.address}</span>
                        {p.board && <> · {p.board}</>}
                        {p.version && <> · {p.version}</>}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 text-xs">
                    <div className={p.is_active ? "text-foreground" : "text-red-500"}>{p.is_active ? `${p.hops ?? "?"} hop${p.hops === 1 ? "" : "s"}` : "missing"}</div>
                    {p.uptime && p.is_active && <div className="text-muted-foreground">up {p.uptime}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
          {peersDiscoveredAt && (
            <p className="text-xs text-muted-foreground">Last discovery {formatDistanceToNow(new Date(peersDiscoveredAt), { addSuffix: true })}. This list only changes when discovery runs.</p>
          )}
        </Card>

        {/* Device health */}
        <Card title="Device health" icon={Activity} action={
          <button type="button" onClick={() => onOpenAdvanced("system-resources")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
        }>
          <div>
            <Row label="Uptime" value={resource?.uptime ?? "-"} />
            <Row label="CPU" value={<span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5 text-muted-foreground" />{cpu !== null && !Number.isNaN(cpu) ? `${cpu}%` : "-"}</span>} />
            {temperature && <Row label="Temperature" value={<span className="inline-flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-muted-foreground" />{temperature} °C</span>} />}
            {voltage && <Row label="Supply voltage" value={<span className="inline-flex items-center gap-1"><Zap className="h-3.5 w-3.5 text-muted-foreground" />{voltage} V</span>} />}
            <Row label="RouterOS" value={firmware?.update_available ? <span className="text-yellow-500">{version} → {firmware.latest_version}</span> : version ?? "-"} />
            <Row label="Management IP" value={<code className="text-xs">{device.host}</code>} />
            <Row label="RoMON" value={summary.romon_enabled === null ? "-" : summary.romon_enabled ? "Enabled" : <span className="text-yellow-500">Disabled</span>} />
          </div>
          <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5"><Network className="h-3.5 w-3.5" /> Refreshes once a minute to spare the metered link.</p>
        </Card>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// container
// ---------------------------------------------------------------------------

interface OobDashboardProps {
  device: Device
  refreshKey?: number
  onOpenAdvanced: (section?: string) => void
}

export function OobDashboard({ device, refreshKey, onOpenAdvanced }: OobDashboardProps) {
  const [summary, setSummary] = useState<OobSummary | null>(null)
  const [peers, setPeers] = useState<RomonPeer[]>([])
  const [peersDiscoveredAt, setPeersDiscoveredAt] = useState<string | null>(null)
  const [resource, setResource] = useState<SystemResource | null>(null)
  const [health, setHealth] = useState<HealthRow[]>([])
  const [firmware, setFirmware] = useState<FirmwareCheckResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [discovering, setDiscovering] = useState(false)
  const [discoverError, setDiscoverError] = useState<string | null>(null)

  const fetchAll = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const [oob, peerList] = await Promise.all([
        api.getOobSummary(device.id),
        api.getRomonPeers(device.id).catch(() => null),
      ])
      setSummary(oob)
      setError(null)
      if (peerList) {
        setPeers(peerList.peers)
        setPeersDiscoveredAt(peerList.discovered_at)
      }
      // Only spend more of the metered link when the device actually answered
      if (oob.success) {
        const [res, hlth] = await Promise.all([
          api.executeCommand(device.id, "/system/resource/print").catch(() => ({ success: false, data: [] })),
          api.executeCommand(device.id, "/system/health/print").catch(() => ({ success: false, data: [] })),
        ])
        setResource(res.success && res.data?.[0] ? (res.data[0] as SystemResource) : null)
        setHealth(hlth.success && hlth.data ? (hlth.data as HealthRow[]) : [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load device data")
    } finally {
      setLoading(false)
    }
  }, [device.id])

  useEffect(() => {
    const version = resource?.version?.split(" ")[0] || device.version
    if (!version) return
    let cancelled = false
    api.checkFirmwareUpdate(version)
      .then((r) => { if (!cancelled) setFirmware(r) })
      .catch(() => { /* non-critical */ })
    return () => { cancelled = true }
  }, [resource?.version, device.version])

  useAutoRefresh({ interval: REFRESH_INTERVAL_MS, onRefresh: () => fetchAll(false) })
  useEffect(() => { fetchAll(true) }, [fetchAll])
  useEffect(() => { if (refreshKey && refreshKey > 0) fetchAll(false) }, [refreshKey, fetchAll])

  const discover = useCallback(async () => {
    setDiscovering(true)
    setDiscoverError(null)
    try {
      const result = await api.discoverRomonPeers(device.id)
      setPeers(result.peers)
      setPeersDiscoveredAt(result.discovered_at)
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : "RoMON discovery failed")
    } finally {
      setDiscovering(false)
    }
  }, [device.id])

  const view = useMemo(() => summary, [summary])

  if (loading && !view) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-xl">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }
  if (!view) {
    return (
      <div className="bg-card rounded-xl p-6 text-sm">
        <div className="text-destructive">{error ?? "Failed to load device data"}</div>
        <button type="button" onClick={() => fetchAll(true)} className="mt-3 text-xs text-muted-foreground hover:text-foreground">Try again</button>
      </div>
    )
  }

  return (
    <OobDashboardView
      device={device}
      summary={view}
      peers={peers}
      peersDiscoveredAt={peersDiscoveredAt}
      resource={resource}
      health={health}
      firmware={firmware}
      discovering={discovering}
      discoverError={discoverError}
      onDiscover={discover}
      onOpenAdvanced={onOpenAdvanced}
    />
  )
}
