"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import {
  Loader2, Network, Activity, Clock, Cpu, Thermometer, Zap, Plug, ArrowUpCircle, AlertTriangle,
  Terminal as TerminalIcon, SlidersHorizontal, ArrowUpFromLine, Cable,
} from "lucide-react"
import { api, type Device, type FirmwareCheckResponse, type SwitchPort, type SwitchSummary } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { roleLabel } from "@/lib/device-roles"
import { formatBytes } from "@/lib/lte-health"
import {
  PORT_TONE_LABEL, hostName, layoutFaceplate, linkSummary, opticSummary, poeSummary, portConnection, portLabel,
  faceplateSize, isSlowLink, portTone, slowLinkNote, vlanSummary, type FaceplateColumn, type PortTone,
} from "@/lib/switch-view"
import { cn } from "@/lib/utils"
import { UplinkTrafficChart } from "@/components/simple-view/uplink-traffic-chart"

/**
 * Simple view for switches: the front panel drawn as it looks on the rack, every port
 * coloured by state, with what is plugged into it one hover away. Read-only; the Advanced
 * view holds the full RouterOS sections.
 */

const REFRESH_INTERVAL_MS = 20_000

interface SystemResource {
  uptime?: string
  version?: string
  cpu_load?: string
  free_memory?: string
  total_memory?: string
}

// ---------------------------------------------------------------------------
// faceplate
// ---------------------------------------------------------------------------

/** Link LED and jack colours per state */
const TONE_LED: Record<PortTone, string> = {
  up: "bg-emerald-400 shadow-[0_0_6px_1px_rgba(52,211,153,0.8)]",
  slow: "bg-orange-400 shadow-[0_0_7px_2px_rgba(251,146,60,0.85)]",
  issue: "bg-red-500 shadow-[0_0_6px_1px_rgba(239,68,68,0.8)]",
  down: "bg-zinc-700",
  disabled: "bg-zinc-800",
}
const TONE_DOT: Record<PortTone, string> = {
  up: "bg-emerald-500", slow: "bg-orange-500", issue: "bg-red-500", down: "bg-zinc-500", disabled: "bg-zinc-700",
}
const TONE_TEXT: Record<PortTone, string> = {
  up: "text-emerald-500", slow: "text-orange-500", issue: "text-red-500", down: "text-muted-foreground", disabled: "text-muted-foreground",
}

function PortDetails({ port }: { port: SwitchPort }) {
  const tone = portTone(port)
  const connection = portConnection(port)
  const poe = poeSummary(port)
  const optic = opticSummary(port)
  const vlan = vlanSummary(port)
  return (
    <div className="flex flex-col gap-1.5 text-xs">
      <div className="flex items-center justify-between gap-3">
        <span className="font-medium text-sm text-foreground">{port.name}{port.is_uplink && <span className="ml-2 text-[10px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-500 font-medium">UPLINK</span>}</span>
        <span className={cn("inline-flex items-center gap-1.5", TONE_TEXT[tone])}>
          <span className={cn("h-1.5 w-1.5 rounded-full", TONE_DOT[tone])} />{PORT_TONE_LABEL[tone]}
        </span>
      </div>
      {port.comment && <div className="text-muted-foreground italic truncate">{port.comment}</div>}
      <div className="text-foreground">{linkSummary(port)}{vlan && <span className="text-muted-foreground"> · {vlan}</span>}</div>
      {connection.title && (
        <div>
          <span className="text-muted-foreground">Connected: </span>
          <span className="text-foreground">{connection.title}</span>
          {connection.detail && <span className="text-muted-foreground"> · {connection.detail}</span>}
        </div>
      )}
      {port.neighbor && port.hosts_count > 0 ? (
        // A link to another switch: the addresses seen here live somewhere behind it
        <div className="text-muted-foreground">{port.hosts_count} address{port.hosts_count === 1 ? "" : "es"} reached through this link</div>
      ) : port.hosts_count > 1 && (
        <div className="text-muted-foreground">
          {port.hosts.slice(0, 4).map(hostName).join(", ")}{port.hosts_count > 4 ? ` and ${port.hosts_count - 4} more` : ""}
        </div>
      )}
      {poe && <div className="text-foreground"><Zap className="inline h-3 w-3 text-amber-500 mr-1" />{poe}</div>}
      {optic && <div className="text-foreground">{optic}</div>}
      {(port.rx_bytes > 0 || port.tx_bytes > 0) && (
        <div className="text-muted-foreground">Since boot: {formatBytes(port.rx_bytes)} in · {formatBytes(port.tx_bytes)} out{port.link_downs ? ` · link dropped ${port.link_downs}×` : ""}</div>
      )}
      {slowLinkNote(port) && (
        <div className="text-orange-500 flex items-start gap-1"><AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />{slowLinkNote(port)}</div>
      )}
      {port.issues.map((issue) => (
        <div key={issue} className="text-red-500 flex items-start gap-1"><AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />{issue}</div>
      ))}
    </div>
  )
}

/** One port: a recessed jack (or cage) with its link LED, lifted slightly on hover. */
/** Jack dimensions: "sm" keeps a 48-port panel inside the card */
type JackSize = "md" | "sm"
const COPPER_BOX: Record<JackSize, string> = { md: "h-11 w-11 gap-1 rounded-[4px] p-[3px]", sm: "h-[26px] w-[26px] gap-0.5 rounded-[3px] p-[2px]" }
const CAGE_BOX: Record<JackSize, string> = { md: "h-9 w-[4.25rem] gap-1 rounded-[3px] p-[3px]", sm: "h-[26px] w-12 gap-0.5 rounded-[3px] p-[2px]" }
const SLOT_BOX: Record<JackSize, { copper: string; cage: string }> = {
  md: { copper: "h-11 w-11", cage: "h-9 w-[4.25rem]" }, sm: { copper: "h-[26px] w-[26px]", cage: "h-[26px] w-12" },
}

function Jack({ port, flipped, align, selected, size, onSelect }: {
  port: SwitchPort
  size: JackSize
  /** Bottom-row jacks are upside down on real hardware: latch and LED at the bottom */
  flipped: boolean
  /** Which edge the hover card hugs, so it never leaves the chassis sideways */
  align: "left" | "center" | "right"
  selected: boolean
  onSelect: (name: string) => void
}) {
  const tone = portTone(port)
  const copper = port.kind === "rj45" || port.kind === "combo"
  const powered = port.poe?.status === "powered-on"
  const empty = port.sfp !== null && !port.sfp.present
  const small = size === "sm"
  const led = <span className={cn("rounded-full transition-colors", small ? "h-[3px] w-2.5" : "h-1 w-4", TONE_LED[tone])} />
  const label = <span className={cn("leading-none text-zinc-400 tabular-nums select-none", small ? "text-[9px]" : "text-[10px]")}>{portLabel(port)}</span>
  const glyph = small ? "h-2.5 w-2.5" : "h-4 w-4"

  return (
    <div className="group relative flex flex-col items-center gap-1">
      {!flipped && label}
      <button
        type="button"
        onClick={() => onSelect(port.name)}
        aria-label={`${port.name}: ${PORT_TONE_LABEL[tone]}`}
        aria-pressed={selected}
        className={cn(
          "relative flex items-center justify-center transition-transform duration-150 outline-none",
          "group-hover:-translate-y-0.5 group-hover:scale-110 focus-visible:scale-110",
          flipped ? "flex-col-reverse" : "flex-col",
          copper ? COPPER_BOX[size] : CAGE_BOX[size],
          // The metal shield around the opening: lit edge on top, shadow below
          "bg-gradient-to-b from-zinc-500 to-zinc-700",
          "shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_2px_3px_rgba(0,0,0,0.6)]",
          selected && "ring-2 ring-blue-400 ring-offset-1 ring-offset-zinc-800",
          tone === "issue" && !selected && "ring-1 ring-red-500",
          port.disabled && "opacity-50",
        )}
      >
        {/* The opening itself: dark, recessed */}
        <span className={cn(
          "relative block w-full flex-1 rounded-[2px] shadow-[inset_0_2px_4px_rgba(0,0,0,0.9)]",
          empty ? "bg-zinc-950/40 border border-dashed border-zinc-600" : "bg-zinc-950",
          tone === "up" && "bg-gradient-to-b from-zinc-950 to-emerald-950",
          tone === "slow" && "bg-gradient-to-b from-zinc-950 to-orange-900",
          tone === "issue" && "bg-gradient-to-b from-zinc-950 to-red-950",
        )}>
          {copper && (
            // Latch notch of an RJ45 jack
            <span className={cn("absolute left-1/2 -translate-x-1/2 bg-zinc-800", small ? "h-1 w-2" : "h-1.5 w-4", flipped ? "bottom-0 rounded-t-[1px]" : "top-0 rounded-b-[1px]")} />
          )}
          {powered && <Zap className={cn("absolute inset-0 m-auto text-amber-400 drop-shadow-[0_0_3px_rgba(251,191,36,0.9)]", glyph)} />}
          {port.is_uplink && !powered && <ArrowUpFromLine className={cn("absolute inset-0 m-auto text-blue-400", glyph)} />}
        </span>
        {led}
      </button>
      {flipped && label}

      {/* Hover card */}
      <div className={cn(
        "pointer-events-none absolute top-full z-50 mt-2 hidden w-72 rounded-lg border border-border bg-popover p-3 text-left shadow-xl",
        "group-hover:block group-focus-within:block",
        align === "left" ? "left-0" : align === "right" ? "right-0" : "left-1/2 -translate-x-1/2",
      )}>
        <PortDetails port={port} />
      </div>
    </div>
  )
}

function PortBank({ columns, rows, copper, size, offset, total, selected, onSelect }: {
  columns: FaceplateColumn[]
  rows: 1 | 2
  size: JackSize
  /** Sizes the empty slot of a half-filled column like the ports around it */
  copper: boolean
  /** Index of this bank's first column across the whole faceplate, for hover-card alignment */
  offset: number
  total: number
  selected: string | null
  onSelect: (name: string) => void
}) {
  return (
    <div className={cn("flex items-stretch", size === "sm" ? "gap-1" : "gap-1.5")}>
      {columns.map((column, idx) => {
        const position = (offset + idx) / Math.max(1, total - 1)
        const align = position < 0.34 ? "left" : position > 0.66 ? "right" : "center"
        return (
          // A gap after every fourth column, as on the real panel
          <div key={(column.bottom ?? column.top)!.name} className={cn("flex flex-col justify-end", size === "sm" ? "gap-1.5" : "gap-2", idx > 0 && idx % 4 === 0 && (size === "sm" ? "ml-2" : "ml-3"))}>
            {/* Top row: even numbers, latch up. Bottom row: odd numbers, upside down as on the real panel */}
            {rows === 2 && (column.top
              ? <Jack port={column.top} flipped={false} align={align} size={size} selected={selected === column.top.name} onSelect={onSelect} />
              : <span aria-hidden className={copper ? SLOT_BOX[size].copper : SLOT_BOX[size].cage} />)}
            {column.bottom && (
              <Jack port={column.bottom} flipped={rows === 2} align={align} size={size} selected={selected === column.bottom.name} onSelect={onSelect} />
            )}
          </div>
        )
      })}
    </div>
  )
}

export function SwitchFaceplate({ summary, selected, onSelect }: {
  summary: SwitchSummary
  selected: string | null
  onSelect: (name: string) => void
}) {
  const layout = useMemo(() => layoutFaceplate(summary.ports), [summary.ports])
  const total = layout.copper.length + layout.optics.length
  const size = faceplateSize(layout)
  return (
    // No overflow clipping here: the hover cards hang below the chassis
    <div className="pb-1">
      {/* Chassis: brushed dark metal with a lit top edge and a soft drop shadow for depth */}
      <div className={cn(
        "relative flex flex-wrap items-center gap-y-4 rounded-xl py-5",
        size === "sm" ? "gap-x-4 px-4" : "gap-x-6 px-6",
        "bg-gradient-to-b from-zinc-700 via-zinc-800 to-zinc-900",
        "shadow-[0_1px_0_rgba(255,255,255,0.18)_inset,0_-2px_0_rgba(0,0,0,0.5)_inset,0_10px_24px_-8px_rgba(0,0,0,0.7)]",
        "border border-zinc-950",
      )}>
        <div className="flex flex-col gap-1.5 pr-2 shrink-0">
          <span className="text-[11px] font-semibold tracking-widest text-zinc-300">{summary.model ?? "SWITCH"}</span>
          <span className="flex items-center gap-1.5 text-[9px] text-zinc-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_5px_1px_rgba(52,211,153,0.8)]" /> PWR
          </span>
        </div>
        {/* A dense panel puts the model name on its own line so the port row gets the full width */}
        {size === "sm" && <span aria-hidden className="basis-full h-0" />}
        {layout.copper.length > 0 && <PortBank columns={layout.copper} rows={layout.copperRows} copper size={size} offset={0} total={total} selected={selected} onSelect={onSelect} />}
        {layout.optics.length > 0 && (
          <div className="flex items-center gap-5 ml-auto">
            <span className="h-10 w-px bg-zinc-600/60" />
            <PortBank columns={layout.optics} rows={layout.opticRows} copper={false} size={size} offset={layout.copper.length} total={total} selected={selected} onSelect={onSelect} />
          </div>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// view (pure: everything comes in through props)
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
const TILE_TONE: Record<Tone, string> = { default: "text-foreground", ok: "text-emerald-500", warn: "text-yellow-500", bad: "text-red-500" }

function Tile({ label, value, sub, tone = "default" }: { label: string; value: string; sub?: string; tone?: Tone }) {
  return (
    <div className="bg-card rounded-xl p-5 min-w-0">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-semibold mt-1 truncate ${TILE_TONE[tone]}`}>{value}</div>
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

const LEGEND: { tone: PortTone; label: string }[] = [
  { tone: "up", label: "Connected" }, { tone: "slow", label: "Below full speed" },
  { tone: "issue", label: "Needs attention" }, { tone: "down", label: "No link" },
]

export interface SwitchDashboardViewProps {
  device: Pick<Device, "id" | "status" | "board" | "version" | "host" | "device_role">
  summary: SwitchSummary
  resource: SystemResource | null
  firmware: FirmwareCheckResponse | null
  selected: string | null
  onSelect: (name: string) => void
  onOpenAdvanced: (section?: string) => void
}

export function SwitchDashboardView({ device, summary, resource, firmware, selected, onSelect, onOpenAdvanced }: SwitchDashboardViewProps) {
  const reachable = summary.success
  const ports = summary.ports
  const problems = ports.filter((p) => !p.disabled && p.issues.length > 0)
  const slow = ports.filter((p) => isSlowLink(p) && p.issues.length === 0)
  const uplinks = ports.filter((p) => p.is_uplink)
  const uplinkDown = uplinks.some((p) => !p.running)
  const active = ports.filter((p) => p.running || p.hosts_count > 0 || p.neighbor || p.issues.length > 0 || p.poe?.status === "powered-on")
  const rowNote = (p: SwitchPort) => p.issues[0] ?? slowLinkNote(p)
  const selectedPort = ports.find((p) => p.name === selected) ?? null
  const version = resource?.version?.split(" ")[0] || device.version
  const cpu = resource?.cpu_load !== undefined ? Number(resource.cpu_load) : null
  const healthy = reachable && problems.length === 0 && slow.length === 0 && !uplinkDown

  const heroText = !reachable
    ? (device.status === "offline" ? "Device is offline" : "Device is not answering")
    : uplinkDown ? "The uplink is down"
    // Same count as the "Needs attention" tile: faults plus links below full speed
    : problems.length > 0 ? `${problems.length + slow.length} port${problems.length + slow.length === 1 ? " needs" : "s need"} attention`
    : slow.length > 0 ? `${slow.length} port${slow.length === 1 ? " is" : "s are"} linked below full speed`
    : "All ports look healthy"

  return (
    <div className="flex flex-col gap-4">
      {/* Hero */}
      <section className="bg-card rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className={cn("h-12 w-12 rounded-full flex items-center justify-center shrink-0",
            healthy ? "bg-emerald-500/10" : reachable ? "bg-yellow-500/10" : "bg-red-500/10")}>
            <Network className={cn("h-6 w-6", healthy ? "text-emerald-500" : reachable ? "text-yellow-500" : "text-red-500")} />
          </div>
          <div className="min-w-0">
            <div className="text-lg font-semibold text-foreground">{heroText}</div>
            <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
              <span>{roleLabel(device) ?? "Switch"} · {summary.model || device.board || "Unknown model"}</span>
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
            <div className="text-foreground">rosctl could not read this switch.</div>
            <div className="text-muted-foreground mt-0.5">{summary.error ?? "No answer from the RouterOS API."}</div>
          </div>
        </div>
      ) : (
        <>
          {/* Tiles */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Tile label="Ports in use" value={`${summary.ports_up} / ${summary.ports_total}`} sub={`${summary.ports_total - summary.ports_up} free or down`} />
            <Tile
              label="Uplink"
              value={uplinks.length === 0 ? "-" : uplinkDown ? "Down" : uplinks[0].rate ?? "Up"}
              sub={uplinks.length === 0 ? "no spanning-tree root port" : `${uplinks.map((p) => p.name).join(", ")}${uplinks[0].neighbor?.identity ? ` to ${uplinks[0].neighbor.identity}` : ""}`}
              tone={uplinks.length === 0 ? "default" : uplinkDown ? "bad" : "ok"}
            />
            <Tile label="Devices on edge ports" value={String(summary.hosts_total)} sub="addresses learned on ports that do not lead to another switch" />
            {summary.has_poe ? (
              <Tile label="PoE delivered" value={`${(summary.poe_watts ?? 0).toFixed(1)} W`} sub={`${summary.poe_ports_powered} port${summary.poe_ports_powered === 1 ? "" : "s"} powering a device`} />
            ) : (
              <Tile
                label="Needs attention"
                value={String(problems.length + slow.length)}
                sub={problems.length + slow.length === 0 ? "no port problems" : [...problems, ...slow].map((p) => p.name).join(", ")}
                tone={problems.length > 0 ? "bad" : slow.length > 0 ? "warn" : "ok"}
              />
            )}
          </div>

          {/* Faceplate */}
          <Card title="Front panel" icon={Cable} action={
            <div className="hidden sm:flex items-center gap-3 text-xs text-muted-foreground">
              {LEGEND.map((l) => (
                <span key={l.tone} className="inline-flex items-center gap-1.5"><span className={cn("h-2 w-2 rounded-full", TONE_DOT[l.tone])} />{l.label}</span>
              ))}
              {summary.has_poe && <span className="inline-flex items-center gap-1"><Zap className="h-3 w-3 text-amber-500" />PoE on</span>}
              <span className="inline-flex items-center gap-1"><ArrowUpFromLine className="h-3 w-3 text-blue-400" />Uplink</span>
            </div>
          }>
            <SwitchFaceplate summary={summary} selected={selected} onSelect={onSelect} />
            {selectedPort ? (
              <div className="rounded-lg border border-border p-4">
                <PortDetails port={selectedPort} />
                {portConnection(selectedPort).deviceId !== null && (
                  <Link href={`/devices/${portConnection(selectedPort).deviceId}`} className="mt-2 inline-block text-xs text-blue-500 hover:underline">
                    Open {portConnection(selectedPort).title?.split(" and ")[0]} in rosctl
                  </Link>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Hover a port to see what is connected to it. Click one to keep its details open.</p>
            )}
          </Card>

          <UplinkTrafficChart deviceId={device.id} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Active ports */}
            <Card title={`Ports in use (${active.length})`} icon={Plug} className="lg:col-span-2" action={
              <button type="button" onClick={() => onOpenAdvanced("interfaces")} className="text-xs text-muted-foreground hover:text-foreground">All interfaces</button>
            }>
              {active.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center">Nothing is connected</div>
              ) : (
                <div className="flex flex-col">
                  {active.map((port) => {
                    const tone = portTone(port)
                    const connection = portConnection(port)
                    return (
                      <button
                        key={port.name}
                        type="button"
                        onClick={() => onSelect(port.name)}
                        className={cn("flex items-center justify-between gap-4 py-2 border-b border-border last:border-0 text-left hover:bg-muted/30 -mx-2 px-2 rounded", selected === port.name && "bg-muted/40")}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className={cn("h-2 w-2 rounded-full shrink-0", TONE_DOT[tone])} />
                          <div className="min-w-0">
                            <div className="text-sm text-foreground truncate">
                              <span className="font-mono text-xs text-muted-foreground mr-2">{port.name}</span>
                              {connection.title ?? <span className="text-muted-foreground">{port.running ? "Link up, nothing identified" : "No link"}</span>}
                              {port.is_uplink && <span className="ml-2 text-[10px] px-1 py-0.5 rounded bg-blue-500/15 text-blue-500 font-medium">UPLINK</span>}
                            </div>
                            <div className={cn("text-xs truncate", port.issues.length ? "text-red-500" : tone === "slow" ? "text-orange-500" : "text-muted-foreground")}>
                              {rowNote(port) ?? [connection.detail, vlanSummary(port), port.comment].filter(Boolean).join(" · ")}
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 text-xs tabular-nums">
                          <div className="text-foreground">{linkSummary(port)}</div>
                          <div className="text-muted-foreground">
                            {port.poe?.status === "powered-on" && port.poe.watts !== null
                              ? `${port.poe.watts.toFixed(1)} W`
                              : port.sfp?.present && port.sfp.rx_power_dbm !== null ? `RX ${port.sfp.rx_power_dbm.toFixed(1)} dBm` : ""}
                          </div>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </Card>

            {/* Device health */}
            <Card title="Device health" icon={Activity} action={
              <button type="button" onClick={() => onOpenAdvanced("system-resources")} className="text-xs text-muted-foreground hover:text-foreground">Details</button>
            }>
              <div>
                <Row label="Uptime" value={resource?.uptime ?? "-"} />
                <Row label="CPU" value={<span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5 text-muted-foreground" />{cpu !== null && !Number.isNaN(cpu) ? `${cpu}%` : "-"}</span>} />
                {summary.health.temperature_c !== null && <Row label="Temperature" value={<span className="inline-flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-muted-foreground" />{Math.round(summary.health.temperature_c)} °C</span>} />}
                {Object.entries(summary.health.psu_voltages).map(([name, volts]) => (
                  <Row key={name} label={name.toUpperCase()} value={volts > 0 ? `${volts.toFixed(1)} V` : <span className="text-muted-foreground">not connected</span>} />
                ))}
                {Object.entries(summary.health.fans).map(([name, rpm]) => <Row key={name} label={name} value={`${rpm} rpm`} />)}
                <Row label="RouterOS" value={firmware?.update_available ? <span className="text-yellow-500">{version} → {firmware.latest_version}</span> : version ?? "-"} />
                <Row label="Management IP" value={<code className="text-xs">{device.host}</code>} />
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// container
// ---------------------------------------------------------------------------

interface SwitchDashboardProps {
  device: Device
  refreshKey?: number
  onOpenAdvanced: (section?: string) => void
}

export function SwitchDashboard({ device, refreshKey, onOpenAdvanced }: SwitchDashboardProps) {
  const [summary, setSummary] = useState<SwitchSummary | null>(null)
  const [resource, setResource] = useState<SystemResource | null>(null)
  const [firmware, setFirmware] = useState<FirmwareCheckResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  const fetchAll = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    try {
      const [sw, res] = await Promise.all([
        api.getSwitchSummary(device.id),
        api.executeCommand(device.id, "/system/resource/print").catch(() => ({ success: false, data: [] })),
      ])
      setSummary(sw)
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

  const toggle = useCallback((name: string) => setSelected((current) => (current === name ? null : name)), [])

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

  return (
    <SwitchDashboardView
      device={device}
      summary={summary}
      resource={resource}
      firmware={firmware}
      selected={selected}
      onSelect={toggle}
      onOpenAdvanced={onOpenAdvanced}
    />
  )
}
