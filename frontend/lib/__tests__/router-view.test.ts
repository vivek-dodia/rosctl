import { describe, expect, it } from "vitest"
import type { RouterSummary, RouterUplink } from "@/lib/api"
import { connectionUsagePercent, formatBps, ospfState, routerNotes, uplinkHealth } from "@/lib/router-view"

const uplink = (extra: Partial<RouterUplink> = {}): RouterUplink => ({
  gateway: "198.51.100.102", interface: "sfp-sfpplus3", distance: 1, active: true, source: "static", comment: null,
  address: "198.51.100.103/31", physical_port: null, link_running: true, link_rate: "10Gbps", neighbor: null,
  neighbor_device_id: null, rx_bps: 1_059_965_080, tx_bps: 128_243_944, ...extra,
})
const backup = (extra: Partial<RouterUplink> = {}) =>
  uplink({ gateway: "10.0.69.25", interface: "ether1", distance: 100, active: false, source: "dhcp", neighbor: "site.SR01", link_rate: "1Gbps", rx_bps: 0, tx_bps: 0, ...extra })

export function summary(extra: Partial<RouterSummary> = {}): RouterSummary {
  return {
    success: true, error: null, fetched_at: null, model: "CCR2004-1G-12S+2XS", uplinks: [uplink(), backup()], interfaces: [],
    route_count: 209, ospf: null, bgp: [], dhcp_servers: [], dhcp_relays: [], connections: 27142, connections_max: 4012032,
    netwatch: [], management_vpn: "ZeroTier mgmt: OK", management_vpn_ok: true,
    health: { temperature_c: 48, fans: {}, states: {} }, ...extra,
  }
}

describe("formatBps", () => {
  it("uses decimal units", () => {
    expect(formatBps(0)).toBe("0 bps")
    expect(formatBps(950)).toBe("950 bps")
    expect(formatBps(350_192)).toBe("350 kbps")
    expect(formatBps(12_500_000)).toBe("12.5 Mbps")
    expect(formatBps(1_059_965_080)).toBe("1.06 Gbps")
    expect(formatBps(null)).toBe("-")
  })
})

describe("uplinkHealth", () => {
  it("is up on the preferred route", () => {
    expect(uplinkHealth([uplink(), backup()])).toMatchObject({ state: "up", ok: true, summary: "Uplink is up on sfp-sfpplus3" })
  })
  it("notices a failover to the backup route", () => {
    const h = uplinkHealth([backup({ active: true }), uplink({ active: false })])
    expect(h).toMatchObject({ state: "on-backup", ok: false, summary: "Running on the backup uplink ether1 through site.SR01" })
  })
  it("reports a down uplink interface and a missing route", () => {
    expect(uplinkHealth([uplink({ link_running: false })])).toMatchObject({ state: "link-down", summary: "The uplink interface sfp-sfpplus3 is down" })
    expect(uplinkHealth([uplink({ active: false })]).summary).toBe("No default route is active")
    expect(uplinkHealth([])).toMatchObject({ state: "none", summary: "No default route is configured" })
  })
  it("is fine with a single route", () => {
    expect(uplinkHealth([uplink({ interface: "BR-WAN" })]).state).toBe("up")
  })
})

describe("routing and capacity", () => {
  const ospf = (full: number, total: number) => ({ instances: ["core"], router_id: "192.0.2.1", neighbors_total: total, neighbors_full: full, not_full: [], recently_changed: [] })
  it("reads OSPF state", () => {
    expect(ospfState(null)).toBe("none")
    expect(ospfState(ospf(122, 122))).toBe("ok")
    expect(ospfState(ospf(120, 122))).toBe("degraded")
    expect(ospfState(ospf(0, 0))).toBe("degraded")
  })
  it("computes connection table usage", () => {
    expect(connectionUsagePercent({ connections: 27142, connections_max: 4012032 })).toBeCloseTo(0.68, 1)
    expect(connectionUsagePercent({ connections: null, connections_max: 100 })).toBeNull()
    expect(connectionUsagePercent({ connections: 5, connections_max: null })).toBeNull()
  })
  it("has nothing to note on a healthy router", () => {
    expect(routerNotes(summary({ ospf: ospf(122, 122) }))).toEqual([])
  })
  it("lists what needs a look, most serious first", () => {
    const notes = routerNotes(summary({
      ospf: ospf(120, 122),
      bgp: [{ name: "transit", remote_address: "198.51.100.1", remote_as: "64500", established: false, uptime: null, prefixes: null }],
      connections: 3_700_000,
      dhcp_servers: [
        { name: "CGNAT", interface: "BR-CGNAT", disabled: false, pool: "cgnat-pool", pool_used: 192, pool_total: 194, lease_time: "30m" },
        { name: "old", interface: "vlan10", disabled: true, pool: "p2", pool_used: 41, pool_total: 41, lease_time: "1d" },
      ],
      management_vpn: "ZeroTier mgmt: ACCESS_DENIED", management_vpn_ok: false,
      health: { temperature_c: 48, fans: {}, states: { fan: "ok", psu1: "ok", psu2: "fail" } },
    }))
    expect(notes.map((n) => [n.tone, n.text])).toEqual([
      ["bad", "BGP session down: transit"],
      ["bad", "2 OSPF neighbours are not fully adjacent"],
      ["warn", "Connection table is 92% full"],
      ["bad", "DHCP pool cgnat-pool is 99% used"],
      ["warn", "Management VPN: ZeroTier mgmt: ACCESS_DENIED"],
      ["warn", "PSU2 reports fail"],
    ])
  })
})
