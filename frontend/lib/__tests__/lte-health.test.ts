import { describe, expect, it } from "vitest"
import type { DefaultRoute, LteModem, WireguardPeer, WireguardTunnel } from "@/lib/api"
import {
  formatAge, formatBytes, lteHealth, metricPercent, metricQuality, peerState, tunnelState, uplinkRole, worstQuality,
} from "@/lib/lte-health"

function modem(extra: Partial<LteModem> = {}): LteModem {
  return {
    name: "lte1", running: true, disabled: false, monitor_available: true,
    status: "connected", registration_status: "registered", operator: "Example Mobile",
    rsrp: -85, rsrq: -9, sinr: 15, ...extra,
  } as LteModem
}
const peer = (seconds: number | null, disabled = false): WireguardPeer =>
  ({ last_handshake_seconds: seconds, disabled } as WireguardPeer)
const tunnel = (peers: WireguardPeer[], disabled = false): WireguardTunnel =>
  ({ name: "wg-mgmt", disabled, peers } as WireguardTunnel)
const route = (via_lte: boolean, distance = 1): DefaultRoute => ({ via_lte, distance } as DefaultRoute)

describe("metricQuality", () => {
  it("buckets RSRP", () => {
    expect(metricQuality("rsrp", -75)).toBe("excellent")
    expect(metricQuality("rsrp", -80)).toBe("excellent")
    expect(metricQuality("rsrp", -81)).toBe("good")
    expect(metricQuality("rsrp", -95)).toBe("fair")
    expect(metricQuality("rsrp", -101)).toBe("poor")
  })
  it("buckets RSRQ and SINR", () => {
    expect(metricQuality("rsrq", -9.5)).toBe("excellent")
    expect(metricQuality("rsrq", -11.5)).toBe("good")
    expect(metricQuality("rsrq", -21)).toBe("poor")
    expect(metricQuality("sinr", 22)).toBe("excellent")
    expect(metricQuality("sinr", 13)).toBe("good")
    expect(metricQuality("sinr", 5)).toBe("fair")
    expect(metricQuality("sinr", -2)).toBe("poor")
  })
  it("is null without a reading", () => {
    expect(metricQuality("rsrp", null)).toBeNull()
    expect(metricQuality("sinr", undefined)).toBeNull()
  })
})

describe("metricPercent", () => {
  it("clamps to the meter", () => {
    expect(metricPercent("rsrp", -60)).toBe(100)
    expect(metricPercent("rsrp", -40)).toBe(100)
    expect(metricPercent("rsrp", -120)).toBe(0)
    expect(metricPercent("rsrp", -90)).toBe(50)
    expect(metricPercent("rsrp", null)).toBe(0)
  })
})

describe("worstQuality", () => {
  it("takes the weakest known metric", () => {
    expect(worstQuality(["excellent", "fair", "good"])).toBe("fair")
    expect(worstQuality(["good", null, "poor"])).toBe("poor")
    expect(worstQuality([null, null])).toBeNull()
  })
})

describe("lteHealth", () => {
  it("is up with a good signal", () => {
    const h = lteHealth(modem())
    expect(h).toMatchObject({ state: "connected", signal: "good", ok: true, summary: "LTE is up on Example Mobile" })
  })
  it("flags a poor signal even while connected", () => {
    const h = lteHealth(modem({ rsrp: -112 }))
    expect(h.state).toBe("connected")
    expect(h.ok).toBe(false)
    expect(h.summary).toContain("signal is poor")
  })
  it("reports roaming", () => {
    expect(lteHealth(modem({ registration_status: "roaming" }))).toMatchObject({ state: "roaming", ok: true })
  })
  it("is down only when the modem says so", () => {
    expect(lteHealth(modem({ registration_status: "searching" }))).toMatchObject({
      state: "down", ok: false, summary: "LTE is down: not registered (searching)",
    })
    expect(lteHealth(modem({ registration_status: null, status: "no-service", operator: null }))).toMatchObject({
      state: "down", summary: "LTE is down: no-service",
    })
  })
  it("does not need the running flag: a registered modem is up", () => {
    // Reported from a Chateau on RouterOS 7.22: operator and signal present, tunnel up, running flag absent
    expect(lteHealth(modem({ running: false }))).toMatchObject({ state: "connected", ok: true })
  })
  it("accepts any positive sign when registration is not reported", () => {
    const bare = { registration_status: null, status: null, running: false, session_uptime: null }
    expect(lteHealth(modem({ ...bare, operator: "Twilio", rsrp: -80, rsrq: -12, sinr: 9 }))).toMatchObject({
      state: "connected", signal: "fair", summary: "LTE is up on Twilio",
    })
    expect(lteHealth(modem({ ...bare, operator: null, session_uptime: "3d4h" })).state).toBe("connected")
    expect(lteHealth(modem({ ...bare, operator: null, status: "connected" })).state).toBe("connected")
    expect(lteHealth(modem({ ...bare, operator: null, running: true })).state).toBe("connected")
  })
  it("says unknown rather than down when the modem reports nothing either way", () => {
    const h = lteHealth(modem({ registration_status: null, status: null, running: false, session_uptime: null, operator: null }))
    expect(h).toMatchObject({ state: "unknown", ok: false })
    expect(h.summary).not.toContain("down")
  })
  it("handles a missing, disabled or silent modem", () => {
    expect(lteHealth(null).state).toBe("none")
    expect(lteHealth(modem({ disabled: true })).state).toBe("disabled")
    expect(lteHealth(modem({ monitor_available: false })).state).toBe("unknown")
    expect(lteHealth(modem({ monitor_available: false, running: false })).state).toBe("down")
  })
  it("does not invent a signal verdict without metrics", () => {
    expect(lteHealth(modem({ rsrp: null, rsrq: null, sinr: null }))).toMatchObject({ state: "connected", signal: null, ok: true })
  })
})

describe("WireGuard", () => {
  it("classifies a peer by handshake age", () => {
    expect(peerState(peer(30))).toBe("up")
    expect(peerState(peer(180))).toBe("up")
    expect(peerState(peer(181))).toBe("idle")
    expect(peerState(peer(601))).toBe("stale")
    expect(peerState(peer(null))).toBe("never")
    expect(peerState(peer(10, true))).toBe("disabled")
  })
  it("rolls peers up into a tunnel state", () => {
    expect(tunnelState(tunnel([peer(20), peer(300)]))).toBe("up")
    expect(tunnelState(tunnel([peer(20), peer(5000)]))).toBe("degraded")
    expect(tunnelState(tunnel([peer(5000), peer(null)]))).toBe("down")
    expect(tunnelState(tunnel([peer(20), peer(null, true)]))).toBe("up")   // disabled peers do not count
    expect(tunnelState(tunnel([]))).toBe("down")
    expect(tunnelState(tunnel([peer(20)], true))).toBe("disabled")
    expect(tunnelState(null)).toBe("none")
  })
})

describe("uplinkRole", () => {
  it("reads the active path from the route order", () => {
    expect(uplinkRole([route(false, 1), route(true, 2)])).toBe("lte-standby")
    expect(uplinkRole([route(true, 1), route(false, 2)])).toBe("lte-active")
    expect(uplinkRole([route(true)])).toBe("lte-only")
    expect(uplinkRole([route(false)])).toBe("no-lte")
    expect(uplinkRole([])).toBe("no-route")
  })
})

describe("formatting", () => {
  it("formats bytes", () => {
    expect(formatBytes(0)).toBe("0 B")
    expect(formatBytes(900)).toBe("900 B")
    expect(formatBytes(1536)).toBe("1.50 KB")
    expect(formatBytes(15.5 * 1024 ** 2)).toBe("15.5 MB")
    expect(formatBytes(250 * 1024 ** 2)).toBe("250 MB")
    expect(formatBytes(1.234 * 1024 ** 3)).toBe("1.23 GB")
    expect(formatBytes(null)).toBe("-")
  })
  it("formats ages", () => {
    expect(formatAge(45)).toBe("45s ago")
    expect(formatAge(125)).toBe("2m ago")
    expect(formatAge(7300)).toBe("2h ago")
    expect(formatAge(200000)).toBe("2d ago")
    expect(formatAge(null)).toBe("never")
  })
})
