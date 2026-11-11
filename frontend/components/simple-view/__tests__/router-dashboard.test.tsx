import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { RouterSummary, RouterUplink } from "@/lib/api"
import { RouterDashboardView, type RouterDashboardViewProps } from "@/components/simple-view/router-dashboard"

const wan: RouterUplink = {
  gateway: "198.51.100.102", interface: "sfp-sfpplus3", distance: 1, active: true, source: "static", comment: null,
  address: "198.51.100.103/31", physical_port: null, link_running: true, link_rate: "10Gbps", neighbor: null,
  neighbor_device_id: null, rx_bps: 1_059_965_080, tx_bps: 128_243_944,
}
const oob: RouterUplink = {
  ...wan, gateway: "10.0.69.25", interface: "ether1", distance: 100, active: false, source: "dhcp", address: "10.0.69.26/30",
  link_rate: "1Gbps", neighbor: "site.SR01", neighbor_device_id: 31, rx_bps: 0, tx_bps: 0,
}

function core(extra: Partial<RouterSummary> = {}): RouterSummary {
  return {
    success: true, error: null, fetched_at: null, model: "CCR2004-1G-12S+2XS", uplinks: [wan, oob],
    interfaces: [
      { name: "sfp-sfpplus3", type: "ether", comment: "WAN", running: true, rate: "10Gbps", rx_bps: 1_059_965_080, tx_bps: 128_243_944,
        link_downs: 5, address: "198.51.100.103/31", neighbor: null, neighbor_device_id: null, sfp_part: "6C-SFP+-LR", sfp_rx_power_dbm: -2.431, sfp_tx_power_dbm: -1.9 },
      { name: "sfp-sfpplus8", type: "ether", comment: null, running: true, rate: "10Gbps", rx_bps: 4_123_640, tx_bps: 79_441_152,
        link_downs: 57, address: null, neighbor: "site.SW01", neighbor_device_id: 12, sfp_part: null, sfp_rx_power_dbm: null, sfp_tx_power_dbm: null },
    ],
    route_count: 209,
    ospf: { instances: ["core"], router_id: "192.0.2.1", neighbors_total: 122, neighbors_full: 122, not_full: [], recently_changed: [] },
    bgp: [],
    dhcp_servers: [
      { name: "security", interface: "vlan30", disabled: false, pool: "pool1", pool_used: 32, pool_total: 141, lease_time: "1d" },
      { name: "mgmt", interface: "vlan10", disabled: true, pool: "pool2", pool_used: 0, pool_total: 41, lease_time: "4w2d" },
    ],
    dhcp_relays: [{ name: "relay-ap", interface: "vlan50-apmgmt", servers: ["192.0.2.248", "192.0.2.197"], disabled: false }],
    connections: 27142, connections_max: 4012032,
    netwatch: [{ host: "192.0.2.53", comment: "resolver", status: "up", since: null, disabled: false }],
    management_vpn: "ZeroTier mgmt: OK", management_vpn_ok: true,
    health: { temperature_c: 48, fans: { fan1: 3915, fan2: 4020 }, states: { fan: "ok", psu1: "ok", psu2: "ok" } },
    ...extra,
  }
}

function render(props: Partial<RouterDashboardViewProps> = {}) {
  return renderToStaticMarkup(
    <RouterDashboardView
      device={{ id: 1, status: "online", board: "CCR2004-1G-12S+2XS", version: "7.22", host: "192.0.2.32", device_role: "Router" }}
      summary={core()}
      resource={{ uptime: "23w6d", version: "7.22 (stable)", cpu_load: "37", free_memory: "3000000000", total_memory: "4000000000" }}
      firmware={null}
      onOpenAdvanced={() => {}}
      {...props}
    />,
  )
}

describe("RouterDashboardView", () => {
  it("shows a healthy core router at a glance", () => {
    const html = render()
    expect(html).toContain("Uplink is up on sfp-sfpplus3")
    expect(html).toContain("1.06 Gbps")
    expect(html).toContain("122 / 122")
    expect(html).toContain("all fully adjacent")
    expect(html).toContain("27,142")
    expect(html).toContain("under 1% of the table")
    expect(html).toContain("IN USE")
    expect(html).toContain("STANDBY")
    expect(html).toContain('href="/devices/31"')            // the backup path leads to a managed OOB box
    expect(html).toContain("32 of 141")
    expect(html).toContain("192.0.2.248, 192.0.2.197")
    expect(html).toContain("link dropped 57×")
    expect(html).toContain("25% memory")
    expect(html).toContain("No adjacency has changed in the last hour.")
  })

  it("leads with a failover to the backup uplink", () => {
    const html = render({ summary: core({ uplinks: [{ ...oob, active: true, rx_bps: 5_000_000, tx_bps: 900_000 }, { ...wan, active: false, link_running: false }] }) })
    expect(html).toContain("Running on the backup uplink ether1 through site.SR01")
    expect(html).toContain("On backup")
    expect(html).toContain("IN USE (BACKUP)")
    expect(html).toContain("LINK DOWN")
  })

  it("lists OSPF neighbours that are down or just came back", () => {
    const html = render({ summary: core({ ospf: {
      instances: ["core"], router_id: "192.0.2.1", neighbors_total: 122, neighbors_full: 120,
      not_full: [{ address: "192.0.2.50", router_id: "192.0.2.50", state: "Init", adjacency: null, adjacency_seconds: null, state_changes: 3, device_id: 9, device_name: "site.SW09" }],
      recently_changed: [{ address: "192.0.2.61", router_id: "192.0.2.61", state: "Full", adjacency: "12m5s", adjacency_seconds: 725, state_changes: 41, device_id: null, device_name: null }],
    } }) })
    expect(html).toContain("2 OSPF neighbours are not fully adjacent")
    expect(html).toContain("120 / 122")
    expect(html).toContain("site.SW09")
    expect(html).toContain("Init")
    expect(html).toContain("re-established 12m5s ago")
    expect(html).toContain("41 state changes")
  })

  it("suits a plain site gateway with no routing protocol", () => {
    const html = render({ summary: core({
      uplinks: [{ ...wan, interface: "BR-WAN", physical_port: "sfp-sfpplus1", link_rate: "1Gbps", neighbor: "site.R01", comment: "Default route" }],
      ospf: null, dhcp_relays: [],
      dhcp_servers: [{ name: "CGNAT", interface: "BR-CGNAT", disabled: false, pool: "cgnat-pool", pool_used: 16, pool_total: 194, lease_time: "30m" }],
      health: { temperature_c: 42, fans: {}, states: { psu1: "ok", psu2: "fail" } },
    }) })
    expect(html).toContain("Uplink is up on BR-WAN")
    expect(html).toContain("via sfp-sfpplus1")
    expect(html).toContain("One default route: there is no backup path")
    expect(html).toContain("No OSPF or BGP on this router")
    expect(html).toContain("DHCP leases")
    expect(html).toContain("16 of 194")
    expect(html).toContain("PSU2 reports fail")
  })

  it("explains itself when the router cannot be read", () => {
    const html = render({
      device: { id: 1, status: "offline", board: "CCR2004", version: "7.22", host: "192.0.2.32", device_role: "Router" },
      summary: core({ success: false, error: "Connection error: timed out", uplinks: [], interfaces: [], ospf: null }),
      resource: null,
    })
    expect(html).toContain("Device is offline")
    expect(html).toContain("Connection error: timed out")
    expect(html).not.toContain("Busiest interfaces")
  })
})
