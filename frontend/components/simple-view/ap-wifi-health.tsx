"use client"

import { useMemo } from "react"
import { Radio } from "lucide-react"
import type { WifiClient } from "@/lib/api"
import {
  BAND_LABEL, QUALITY_LABEL, QUALITY_ORDER, SIGNAL_THRESHOLDS,
  summarizeWifiHealth, type HealthVerdict, type SignalQuality,
} from "@/lib/wifi-health"
import { MacAddress } from "@/components/mac-address"
import { cn } from "@/lib/utils"

const QUALITY_COLOR: Record<SignalQuality, string> = {
  excellent: "bg-emerald-500", good: "bg-lime-500", fair: "bg-amber-500", weak: "bg-red-500",
}
const QUALITY_RANGE: Record<SignalQuality, string> = {
  excellent: `${SIGNAL_THRESHOLDS.excellent} dBm or better`,
  good: `${SIGNAL_THRESHOLDS.good} to ${SIGNAL_THRESHOLDS.excellent - 1} dBm`,
  fair: `${SIGNAL_THRESHOLDS.fair} to ${SIGNAL_THRESHOLDS.good - 1} dBm`,
  weak: `below ${SIGNAL_THRESHOLDS.fair} dBm`,
}
const VERDICT_STYLE: Record<HealthVerdict, { label: string; className: string }> = {
  good: { label: "Good", className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" },
  fair: { label: "Fair", className: "bg-amber-500/15 text-amber-600 dark:text-amber-400" },
  poor: { label: "Poor", className: "bg-red-500/15 text-red-600 dark:text-red-400" },
  idle: { label: "Idle", className: "bg-muted text-muted-foreground" },
  unknown: { label: "No signal data", className: "bg-muted text-muted-foreground" },
}

/** How many flagged clients to list before collapsing the rest into a count */
const MAX_FLAGGED_SHOWN = 6

function clientName(c: WifiClient) {
  return c.lease_device_name || c.hostname || null
}

/**
 * Signal quality of the clients on this AP right now: distribution, per-band averages and
 * the clients that need attention. Computed from the registration table the page already has.
 */
export function ApWifiHealth({ clients }: { clients: WifiClient[] }) {
  const health = useMemo(() => summarizeWifiHealth(clients), [clients])
  const verdict = VERDICT_STYLE[health.verdict]
  const shown = health.flagged.slice(0, MAX_FLAGGED_SHOWN)
  const hidden = health.flagged.length - shown.length

  return (
    <div className="bg-card rounded-lg border border-border">
      <div className="p-4 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="h-4 w-4 text-muted-foreground shrink-0" />
          <h2 className="text-sm font-medium text-foreground">WiFi health</h2>
          <span className={cn("text-[11px] px-1.5 py-0.5 rounded font-medium", verdict.className)}>{verdict.label}</span>
        </div>
        <p className="text-xs text-muted-foreground text-right truncate">{health.summary}</p>
      </div>

      {health.measured === 0 ? (
        <div className="p-4 text-sm text-muted-foreground">
          {health.total === 0
            ? "Signal quality appears here once devices connect."
            : "This AP is not reporting signal strength for its clients."}
        </div>
      ) : (
        <div className="p-4 grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Distribution */}
          <div className="lg:col-span-2 space-y-3">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">Signal across {health.measured} {health.measured === 1 ? "device" : "devices"}</span>
              {health.avgSignal !== null && <span className="text-xs text-muted-foreground">average <span className="text-foreground tabular-nums">{health.avgSignal} dBm</span></span>}
            </div>
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted" role="img"
              aria-label={QUALITY_ORDER.map((q) => `${health.counts[q]} ${QUALITY_LABEL[q].toLowerCase()}`).join(", ")}>
              {QUALITY_ORDER.map((q) => health.counts[q] > 0 && (
                <div key={q} className={QUALITY_COLOR[q]} style={{ width: `${(health.counts[q] / health.measured) * 100}%` }} title={`${QUALITY_LABEL[q]}: ${health.counts[q]}`} />
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {QUALITY_ORDER.map((q) => (
                <div key={q} className="flex items-start gap-2" title={QUALITY_RANGE[q]}>
                  <span className={cn("mt-1 h-2 w-2 rounded-full shrink-0", QUALITY_COLOR[q])} />
                  <div className="min-w-0">
                    <div className="text-sm text-foreground tabular-nums">{health.counts[q]} <span className="text-xs text-muted-foreground">{QUALITY_LABEL[q]}</span></div>
                    <div className="text-[11px] text-muted-foreground truncate">{QUALITY_RANGE[q]}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bands */}
          <div className="space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-muted-foreground">By band</span>
              {health.highBandShare !== null && (
                <span className="text-xs text-muted-foreground" title="Share of devices on 5 GHz or 6 GHz. A low share on a dual-band AP means devices are crowding 2.4 GHz.">
                  <span className="text-foreground tabular-nums">{Math.round(health.highBandShare * 100)}%</span> on 5/6 GHz
                </span>
              )}
            </div>
            {health.bands.length === 0 ? (
              <div className="text-xs text-muted-foreground">Band not reported</div>
            ) : health.bands.map((b) => (
              <div key={b.band} className="flex items-center justify-between text-sm">
                <span className="text-foreground">{BAND_LABEL[b.band]}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {b.clients} {b.clients === 1 ? "device" : "devices"}
                  {b.avgSignal !== null && <> · avg {b.avgSignal} dBm</>}
                  {b.weak > 0 && <span className="text-red-600 dark:text-red-400"> · {b.weak} weak</span>}
                </span>
              </div>
            ))}
          </div>

          {/* Clients needing attention */}
          {health.flagged.length > 0 && (
            <div className="lg:col-span-3 border-t border-border pt-3">
              <div className="text-xs text-muted-foreground mb-1">Needs attention</div>
              <div className="flex flex-col">
                {shown.map(({ client, issue, reason }, idx) => (
                  <div key={`${client.mac_address}-${idx}`} className="flex items-center justify-between gap-4 py-1.5">
                    <div className="min-w-0 flex items-center gap-2">
                      <span className={cn(
                        "text-[10px] px-1 py-0.5 rounded font-medium shrink-0",
                        issue === "sticky" ? "bg-red-500/15 text-red-600 dark:text-red-400" : "bg-amber-500/15 text-amber-600 dark:text-amber-400",
                      )}>{issue === "sticky" ? "Stuck" : "Weak"}</span>
                      <div className="min-w-0">
                        <div className="text-sm text-foreground truncate">
                          {clientName(client) || (client.mac_address ? <MacAddress mac={client.mac_address} className="text-sm" /> : "Unknown device")}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">{reason}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 text-xs tabular-nums">
                      <div className="text-foreground">{client.signal} dBm</div>
                      <div className="text-muted-foreground">{client.uptime ?? ""}</div>
                    </div>
                  </div>
                ))}
              </div>
              {hidden > 0 && <div className="text-xs text-muted-foreground pt-1">and {hidden} more with a weak signal</div>}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
