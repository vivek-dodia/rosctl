"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import {
  Loader2, Globe, Activity, Clock, Cpu, Thermometer, Fan, ArrowUpCircle, AlertTriangle, ArrowDown, ArrowUp,
  Terminal as TerminalIcon, SlidersHorizontal, Waypoints, Network, Server, Radar, ShieldCheck,
} from "lucide-react"
import { api, type Device, type FirmwareCheckResponse, type OspfNeighbor, type RouterSummary, type RouterUplink } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { roleLabel } from "@/lib/device-roles"
import { connectionUsagePercent, formatBps, ospfState, routerNotes, uplinkHealth } from "@/lib/router-view"
import { cn } from "@/lib/utils"
import { UplinkTrafficChart } from "@/components/simple-view/uplink-traffic-chart"

/**
 * Simple view for routers: is traffic leaving and over which uplink, is routing converged,
 * and are the services a site leans on (DHCP, the NAT table, the management VPN) healthy.
 * Read-only; the Advanced view holds the full RouterOS sections.
 */

const REFRESH_INTERVAL_MS = 15_000

interface SystemResource {
  uptime?: string
  version?: string
  cpu_load?: string
  free_memory?: string
  total_memory?: string
}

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
const TONE_TEXT: Record<Tone, string> = { default: "text-foreground", ok: "text-emerald-500", warn: "text-yellow-500", bad: "text-red-500" }

function Tile({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: Tone }) {
  return (
    <div className="bg-card rounded-xl p-5 min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold mt-1 truncate ${TONE_TEXT[tone]}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground mt-1 truncate" title={sub}>{sub}</div>}
    </div>
  )
}

function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5 border-b border-border last:border-0">
      <span className="text-sm text-muted-foreground shrink-0">{label}</span>
      <span className="text-sm text-foreground text-right truncate">{value}</span>
    </div>
  )
}

function Rates({ rx, tx }: { rx: number | null; tx: number | null }) {
  return (
    <span className="inline-flex items-center gap-2 tabular-nums">
      <span className="inline-flex items-center gap-0.5"><ArrowDown className="h-3 w-3 text-emerald-500" />{formatBps(rx)}</span>
      <span className="inline-flex items-center gap-0.5"><ArrowUp className="h-3 w-3 text-blue-500" />{formatBps(tx)}</span>
    </span>
  )
}

function DeviceName({ name, deviceId }: { name: string; deviceId: number | null }) {
  return deviceId !== null
    ? <Link href={`/devices/${deviceId}`} className="hover:underline">{name}</Link>
    : <>{name}</>
}

function UplinkRow({ uplink, preferred }: { uplink: RouterUplink; preferred: boolean }) {
  const down = uplink.link_running === false
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 border-b border-border last:border-0">
      <div className="flex items-start gap-3 min-w-0">
        <span className={cn("mt-1.5 h-2 w-2 rounded-full shrink-0", uplink.active ? (preferred ? "bg-emerald-500" : "bg-yellow-500") : down ? "bg-red-500" : "bg-zinc-500")} />
        <div className="min-w-0">
          <div className="text-sm text-foreground truncate">
            {uplink.interface ?? uplink.gateway ?? "?"}
            {uplink.physical_port && <span className="text-muted-foreground"> via {uplink.physical_port}</span>}
            <span className={cn("ml-2 text-[10px] px-1 py-0.5 rounded font-medium",
              uplink.active ? (preferred ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-yellow-500/15 text-yellow-600 dark:text-yellow-400") : "bg-muted text-muted-foreground")}>
              {uplink.active ? (preferred ? "IN USE" : "IN USE (BACKUP)") : down ? "LINK DOWN" : "STANDBY"}
            </span>
          </div>
          <div className="text-xs text-muted-foreground truncate">
            gateway <span className="font-mono">{uplink.gateway ?? "?"}</span>
            {uplink.address && <> · this router <span className="font-mono">{uplink.address}</span></>}
            {uplink.neighbor && <> · to <DeviceName name={uplink.neighbor} deviceId={uplink.neighbor_device_id} /></>}
            {uplink.comment && <> · {uplink.comment}</>}
          </div>
        </div>
      </div>
      <div className="text-right shrink-0 text-xs">
        <div className="text-foreground">{uplink.link_rate ?? (down ? "down" : "")}<span className="text-muted-foreground"> · {uplink.source} · distance {uplink.distance ?? "?"}</span></div>
        {uplink.active && <div className="text-muted-foreground mt-0.5"><Rates rx={uplink.rx_bps} tx={uplink.tx_bps} /></div>}
      </div>
    </div>
  )
}

function OspfLine({ neighbor, tone }: { neighbor: OspfNeighbor; tone: "bad" | "warn" }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 border-b border-border last:border-0 text-xs">
      <span className="min-w-0 truncate">
        <span className={cn("inline-block h-1.5 w-1.5 rounded-full mr-2", tone === "bad" ? "bg-red-500" : "bg-yellow-500")} />
        <span className="text-foreground">
          {neighbor.device_name
            ? <DeviceName name={neighbor.device_name} deviceId={neighbor.device_id} />
            : <span className="font-mono">{neighbor.address ?? neighbor.router_id}</span>}
        </span>
        {neighbor.device_name && <span className="text-muted-foreground font-mono"> {neighbor.address}</span>}
      </span>
      <span className={cn("shrink-0", tone === "bad" ? "text-red-500" : "text-muted-foreground")}>
        {tone === "bad" ? neighbor.state ?? "down" : `re-established ${neighbor.adjacency} ago`}
        {neighbor.state_changes !== null && neighbor.state_changes > 20 && <span className="text-yellow-500"> · {neighbor.state_changes} state changes</span>}
      </span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// view (pure: everything comes in through props)
// ---------------------------------------------------------------------------

export interface RouterDashboardViewProps {
  device: Pick<Device, "id" | "status" | "board" | "version" | "host" | "device_role">
  summary: RouterSummary
  resource: SystemResource | null
  firmware: FirmwareCheckResponse | null
  onOpenAdvanced: (section?: string) => void
}

export function RouterDashboardView({ device, summary, resource, firmware, onOpenAdvanced }: RouterDashboardViewProps) {
  const reachable = summary.success
  const uplink = uplinkHealth(summary.uplinks)
  const notes = reachable ? routerNotes(summary) : []
  const bad = notes.filter((n) => n.tone === "bad")
  const preferredDistance = Math.min(...summary.uplinks.map((u) => u.distance ?? 255))
  const ospf = summary.ospf
  const usage = connectionUsagePercent(summary)
  const version = resource?.version?.split(" ")[0] || device.version
  const cpu = resource?.cpu_load !== undefined ? Number(resource.cpu_load) : null
  const memUsed = resource?.free_memory && resource?.total_memory
    ? Math.round((1 - Number(resource.free_memory) / Number(resource.total_memory)) * 100) : null
  const activeServers = summary.dhcp_servers.filter((s) => !s.disabled)
  const leases = activeServers.reduce((n, s) => n + (s.pool_used ?? 0), 0)

  const healthy = reachable && uplink.ok && bad.length === 0
  const heroText = !reachable
    ? (device.status === "offline" ? "Device is offline" : "Device is not answering")
    : !uplink.ok ? uplink.summary
    : bad.length > 0 ? bad[0].text
    : uplink.summary

  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <section className="bg-card rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className={cn("h-12 w-12 rounded-full flex items-center justify-center shrink-0",
            healthy ? "bg-emerald-500/10" : reachable ? "bg-yellow-500/10" : "bg-red-500/10")}>
            <Globe className={cn("h-6 w-6", healthy ? "text-emerald-500" : reachable ? "text-yellow-500" : "text-red-500")} />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-semibold text-foreground">{heroText}</div>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span>{roleLabel(device) ?? "Router"} · {summary.model || device.board || "Unknown model"}</span>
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

      {!reachable ? (
        <div className="bg-card rounded-xl p-4 flex items-start gap-3 border border-red-500/30">
          <AlertTriangle className="h-4 w-4 text-red-500 mt-0.5 shrink-0" />
          <div className="text-sm">
            <div className="text-foreground">rosctl could not read this router.</div>
            <div className="text-muted-foreground mt-0.5">{summary.error ?? "No answer from the RouterOS API."}</div>
          </div>
        </div>
      ) : (
        <>
          {notes.length > 0 && (
            <div className="bg-card rounded-xl p-4 flex flex-col gap-1.5">
              {notes.map((note) => (
                <div key={note.text} className={cn("text-sm flex items-start gap-2", note.tone === "bad" ? "text-red-500" : "text-yellow-500")}>
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />{note.text}
                </div>
              ))}
            </div>
          )}

          {/* Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile
              label="Uplink"
              value={uplink.state === "up" ? "Up" : uplink.state === "on-backup" ? "On backup" : uplink.state === "link-down" ? "Down" : "No route"}
              sub={uplink.active ? `${uplink.active.interface ?? "?"}${uplink.active.link_rate ? ` · ${uplink.active.link_rate}` : ""}` : undefined}
              tone={uplink.state === "up" ? "ok" : uplink.state === "on-backup" ? "warn" : "bad"}
            />
            <Tile
              label="Traffic now"
              value={uplink.active ? formatBps(uplink.active.rx_bps) : "-"}
              sub={uplink.active ? `down · ${formatBps(uplink.active.tx_bps)} up` : undefined}
            />
            {ospf ? (
              <Tile
                label="OSPF neighbours"
                value={`${ospf.neighbors_full} / ${ospf.neighbors_total}`}
                sub={ospfState(ospf) === "ok" ? "all fully adjacent" : "not all fully adjacent"}
                tone={ospfState(ospf) === "ok" ? "ok" : "bad"}
              />
            ) : summary.bgp.length > 0 ? (
              <Tile
                label="BGP sessions"
                value={`${summary.bgp.filter((s) => s.established).length} / ${summary.bgp.length}`}
                sub="established"
                tone={summary.bgp.every((s) => s.established) ? "ok" : "bad"}
              />
            ) : (
              <Tile label="DHCP leases" value={activeServers.length ? String(leases) : "-"} sub={activeServers.length ? `across ${activeServers.length} server${activeServers.length === 1 ? "" : "s"}` : "no DHCP server here"} />
            )}
            <Tile
              label="Connections tracked"
              value={summary.connections !== null ? summary.connections.toLocaleString() : "-"}
              sub={usage !== null ? `${usage < 1 ? "under 1" : Math.round(usage)}% of the table` : undefined}
              tone={usage !== null && usage >= 95 ? "bad" : usage !== null && usage >= 80 ? "warn" : "default"}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Uplinks */}
            <Card title="Uplinks" icon={Globe} className="lg:col-span-2" action={
              <button type="button" onClick={() => onOpenAdvanced("ip-routes")} className="text-xs text-muted-foreground hover:text-foreground">
                {summary.route_count !== null ? `${summary.route_count} routes` : "Routes"}
              </button>
            }>
              {summary.uplinks.length === 0 ? (
                <div className="text-sm text-muted-foreground">This router has no IPv4 default route.</div>
              ) : (
                <div className="flex flex-col">
                  {summary.uplinks.map((u, idx) => (
                    <UplinkRow key={`${u.interface}-${u.gateway}-${idx}`} uplink={u} preferred={(u.distance ?? 255) === preferredDistance} />
                  ))}
                </div>
              )}
              {summary.uplinks.length === 1 && <p className="text-xs text-muted-foreground">One default route: there is no backup path if this uplink fails.</p>}
            </Card>

            {/* Routing */}
            <Card title="Routing" icon={Waypoints} action={
              <button type="button" onClick={() => onOpenAdvanced("routing-overview")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
            }>
              {!ospf && summary.bgp.length === 0 ? (
                <div className="text-sm text-muted-foreground">No OSPF or BGP on this router. It forwards using static and connected routes only.</div>
              ) : (
                <div className="flex flex-col gap-3">
                  {ospf && (
                    <div>
                      <Row label={`OSPF ${ospf.instances.join(", ")}`} value={<span className={ospfState(ospf) === "ok" ? "text-emerald-500" : "text-red-500"}>{ospf.neighbors_full} of {ospf.neighbors_total} full</span>} />
                      {ospf.router_id && <Row label="Router ID" value={<code className="text-xs">{ospf.router_id}</code>} />}
                      {ospf.not_full.map((n) => <OspfLine key={`nf-${n.address}-${n.router_id}`} neighbor={n} tone="bad" />)}
                      {ospf.recently_changed.map((n) => <OspfLine key={`rc-${n.address}-${n.router_id}`} neighbor={n} tone="warn" />)}
                      {ospf.not_full.length === 0 && ospf.recently_changed.length === 0 && ospf.neighbors_total > 0 && (
                        <p className="text-xs text-muted-foreground mt-2">No adjacency has changed in the last hour.</p>
                      )}
                    </div>
                  )}
                  {summary.bgp.map((s) => (
                    <Row key={s.name ?? s.remote_address} label={`BGP ${s.name ?? ""}`} value={
                      <span className={s.established ? "text-foreground" : "text-red-500"}>
                        {s.established ? `up ${s.uptime ?? ""}` : "down"}
                        <span className="text-muted-foreground"> · AS{s.remote_as ?? "?"}{s.prefixes !== null ? ` · ${s.prefixes.toLocaleString()} prefixes` : ""}</span>
                      </span>
                    } />
                  ))}
                </div>
              )}
            </Card>
          </div>

          <UplinkTrafficChart deviceId={device.id} title="WAN traffic" />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Interfaces */}
            <Card title={`Busiest interfaces (${summary.interfaces.length})`} icon={Network} className="lg:col-span-2" action={
              <button type="button" onClick={() => onOpenAdvanced("interfaces")} className="text-xs text-muted-foreground hover:text-foreground">All interfaces</button>
            }>
              {summary.interfaces.length === 0 ? (
                <div className="text-sm text-muted-foreground">No interface is up.</div>
              ) : (
                <div className="flex flex-col">
                  {summary.interfaces.map((i) => (
                    <div key={i.name} className="flex items-center justify-between gap-4 py-2 border-b border-border last:border-0">
                      <div className="min-w-0">
                        <div className="text-sm text-foreground truncate">
                          <span className="font-mono text-xs">{i.name}</span>
                          {i.comment && i.comment !== i.neighbor && <span className="ml-2 text-muted-foreground">{i.comment}</span>}
                          {i.neighbor && <span className="ml-2 text-muted-foreground">to <DeviceName name={i.neighbor} deviceId={i.neighbor_device_id} /></span>}
                        </div>
                        <div className="text-xs text-muted-foreground truncate">
                          {[i.type, i.rate, i.address, i.sfp_rx_power_dbm !== null ? `RX ${i.sfp_rx_power_dbm.toFixed(1)} dBm` : null].filter(Boolean).join(" · ")}
                          {i.link_downs !== null && i.link_downs >= 10 && <span className="text-yellow-500"> · link dropped {i.link_downs}×</span>}
                        </div>
                      </div>
                      <div className="text-xs text-foreground shrink-0"><Rates rx={i.rx_bps} tx={i.tx_bps} /></div>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <div className="flex flex-col gap-4">
              {/* DHCP */}
              <Card title="DHCP" icon={Server} action={
                <button type="button" onClick={() => onOpenAdvanced("ip-dhcp-server")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
              }>
                {summary.dhcp_servers.length === 0 && summary.dhcp_relays.length === 0 ? (
                  <div className="text-sm text-muted-foreground">No DHCP server or relay on this router.</div>
                ) : (
                  <div>
                    {summary.dhcp_servers.map((s) => {
                      const pct = s.pool_total && s.pool_used !== null ? Math.round((s.pool_used / s.pool_total) * 100) : null
                      return (
                        <Row key={s.name} label={`${s.name}${s.disabled ? " (off)" : ""}`} value={
                          s.disabled ? <span className="text-muted-foreground">disabled</span>
                            : pct !== null ? <span className={pct >= 90 ? "text-yellow-500" : ""}>{s.pool_used} of {s.pool_total} <span className="text-muted-foreground">· {pct}%</span></span>
                            : <span className="text-muted-foreground">{s.interface ?? "-"}</span>
                        } />
                      )
                    })}
                    {summary.dhcp_relays.map((r) => (
                      <Row key={r.name} label={`Relay ${r.interface ?? r.name}`} value={
                        r.disabled ? <span className="text-muted-foreground">disabled</span> : <span className="font-mono text-xs">{r.servers.join(", ")}</span>
                      } />
                    ))}
                  </div>
                )}
              </Card>

              {/* Reachability and health */}
              <Card title="Health" icon={Activity} action={
                <button type="button" onClick={() => onOpenAdvanced("system-resources")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
              }>
                <div>
                  <Row label="CPU" value={<span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5 text-muted-foreground" />{cpu !== null && !Number.isNaN(cpu) ? `${cpu}%` : "-"}{memUsed !== null && <span className="text-muted-foreground"> · {memUsed}% memory</span>}</span>} />
                  {summary.health.temperature_c !== null && <Row label="Temperature" value={<span className="inline-flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-muted-foreground" />{Math.round(summary.health.temperature_c)} °C</span>} />}
                  {Object.entries(summary.health.fans).length > 0 && (
                    <Row label="Fans" value={<span className="inline-flex items-center gap-1"><Fan className="h-3.5 w-3.5 text-muted-foreground" />{Object.values(summary.health.fans).map((rpm) => `${rpm}`).join(" / ")} rpm</span>} />
                  )}
                  {Object.entries(summary.health.states).filter(([name]) => name.startsWith("psu")).map(([name, state]) => (
                    <Row key={name} label={name.toUpperCase()} value={<span className={state.toLowerCase() === "ok" ? "" : "text-yellow-500"}>{state}</span>} />
                  ))}
                  {summary.management_vpn && (
                    <Row label="Management VPN" value={<span className={cn("inline-flex items-center gap-1", summary.management_vpn_ok ? "" : "text-yellow-500")}><ShieldCheck className="h-3.5 w-3.5 text-muted-foreground" />{summary.management_vpn}</span>} />
                  )}
                  {summary.netwatch.filter((p) => !p.disabled).map((p) => (
                    <Row key={p.host} label={<span className="inline-flex items-center gap-1" title={p.host}><Radar className="h-3.5 w-3.5" />{p.comment || p.host}</span>} value={
                      <span className={p.status === "up" ? "text-emerald-500" : p.status === "down" ? "text-red-500" : "text-muted-foreground"}>{p.status ?? "unknown"}</span>
                    } />
                  ))}
                  <Row label="RouterOS" value={firmware?.update_available ? <span className="text-yellow-500">{version} → {firmware.latest_version}</span> : version ?? "-"} />
                  <Row label="Management IP" value={<code className="text-xs">{device.host}</code>} />
                </div>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// container
// ---------------------------------------------------------------------------

interface RouterDashboardProps {
  device: Device
  refreshKey?: number
  onOpenAdvanced: (section?: string) => void
}

export function RouterDashboard({ device, refreshKey, onOpenAdvanced }: RouterDashboardProps) {
  const [summary, setSummary] = useState<RouterSummary | null>(null)
  const [resource, setResource] = useState<SystemResource | null>(null)
  const [firmware, setFirmware] = useState<FirmwareCheckResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchAll = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const [rt, res] = await Promise.all([
        api.getRouterSummary(device.id),
        api.executeCommand(device.id, "/system/resource/print").catch(() => ({ success: false, data: [] })),
      ])
      setSummary(rt)
      setError(null)
      setResource(res.success && res.data?.[0] ? (res.data[0] as SystemResource) : null)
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

  if (loading && !summary) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-xl">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }
  if (!summary) {
    return (
      <div className="bg-card rounded-xl p-6 text-sm">
        <div className="text-destructive">{error ?? "Failed to load device data"}</div>
        <button type="button" onClick={() => fetchAll(true)} className="mt-3 text-xs text-muted-foreground hover:text-foreground">Try again</button>
      </div>
    )
  }
  return <RouterDashboardView device={device} summary={summary} resource={resource} firmware={firmware} onOpenAdvanced={onOpenAdvanced} />
}
