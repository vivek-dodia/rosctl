import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { LteModem, OobSummary, RomonPeer } from "@/lib/api"
import { OobDashboardView, type OobDashboardViewProps } from "@/components/simple-view/oob-dashboard"

const MB = 1024 ** 2
const GB = 1024 ** 3

const modem: LteModem = {
  name: "lte1", running: true, disabled: false, comment: null, monitor_available: true,
  status: "connected", registration_status: "registered", operator: "Example Mobile", access_technology: "LTE",
  primary_band: "B4@20Mhz earfcn: 2175 phy-cellid: 311", ca_band: null, session_uptime: "3d4h",
  rssi: -67, rsrp: -88, rsrq: -9, sinr: 16, cqi: 11, cell_id: "12345678", enb_id: "48225", phy_cellid: "311", lac: "4101",
  manufacturer: "MikroTik", model: "R11e-LTE6", revision: "020", imei: "350000000000001", iccid: "8901000000000000001",
  apn: "internet", ip_address: "100.64.1.2/32", rx_bytes: 1200, tx_bytes: 300,
}

function summary(extra: Partial<OobSummary> = {}): OobSummary {
  return {
    success: true, error: null, fetched_at: "2026-11-11T00:00:00Z",
    modems: [modem],
    tunnels: [{
      name: "wg-mgmt", running: true, disabled: false, listen_port: 13231, ip_address: "10.255.0.9/24", rx_bytes: 9, tx_bytes: 8,
      peers: [{ name: "core", interface: "wg-mgmt", endpoint: "198.51.100.7:51820", allowed_address: "10.255.0.0/24",
        disabled: false, last_handshake: "1m5s", last_handshake_seconds: 65, rx_bytes: 5 * MB, tx_bytes: 7 * MB }],
    }],
    default_routes: [
      { gateway: "192.0.2.1", interface: "ether1", distance: 1, via_lte: false },
      { gateway: "lte1", interface: "lte1", distance: 2, via_lte: true },
    ],
    romon_enabled: true,
    usage: {
      month: "2026-11", lte_total_bytes: 1.5 * GB, projected_lte_bytes: 4 * GB,
      collecting_since: "2026-11-02", last_sample_at: "2026-11-10T23:40:00Z", includes_live: true,
      interfaces: [
        { interface: "lte1", kind: "lte", rx_bytes: 1.2 * GB, tx_bytes: 0.3 * GB, total_bytes: 1.5 * GB,
          days: [{ day: "2026-11-09", rx_bytes: 600 * MB, tx_bytes: 100 * MB }, { day: "2026-11-10", rx_bytes: 620 * MB, tx_bytes: 200 * MB }] },
        { interface: "wg-mgmt", kind: "wireguard", rx_bytes: 40 * MB, tx_bytes: 60 * MB, total_bytes: 100 * MB, days: [] },
      ],
    },
    ...extra,
  }
}

const peer = (id: number, identity: string, is_active: boolean, linked: number | null = null): RomonPeer => ({
  id, device_id: 1, address: `02:00:00:00:00:0${id}`, cost: 200, hops: 1, path: null, l2mtu: 1500, identity,
  version: "7.16", board: "CRS326", uptime: "5d", is_active, linked_device_id: linked,
  linked_device_name: linked ? identity : null, discovered_at: "2026-11-10T20:00:00Z",
})

function render(props: Partial<OobDashboardViewProps> = {}) {
  return renderToStaticMarkup(
    <OobDashboardView
      device={{ id: 1, status: "online", board: "LtAP mini", version: "7.16", host: "192.0.2.50", device_role: "OOB-lte" }}
      summary={summary()}
      peers={[peer(1, "000007.001.SW01", true, 12), peer(2, "000007.001.SW02", false)]}
      peersDiscoveredAt="2026-11-10T20:00:00Z"
      resource={{ uptime: "12d3h", version: "7.16 (stable)", cpu_load: "4" }}
      health={[{ name: "voltage", value: "24.1" }, { name: "temperature", value: "41" }]}
      firmware={null}
      onDiscover={() => {}}
      onOpenAdvanced={() => {}}
      {...props}
    />,
  )
}

describe("OobDashboardView", () => {
  it("shows a healthy box at a glance", () => {
    const html = render()
    expect(html).toContain("LTE is up on Example Mobile")
    expect(html).toContain("OOB-lte")
    expect(html).toContain("Connected")
    expect(html).toContain("RSRP -88 dBm")
    expect(html).toContain("1.50 GB")
    expect(html).toContain("on pace for 4.00 GB this month")
    expect(html).toContain("LTE is standing by behind a wired uplink")
    expect(html).toContain("handshake 1m ago")
    expect(html).toContain("RoMON neighbours (1 up, 1 missing)")
    expect(html).toContain('href="/devices/12"')
    expect(html).toContain("24.1 V")
  })

  it("never renders the IMSI and shows no key material", () => {
    const html = render()
    expect(html).not.toMatch(/imsi/i)
    expect(html).not.toMatch(/private|preshared|public-key/i)
  })

  it("warns when traffic is running over LTE instead of the wired uplink", () => {
    const html = render({ summary: summary({ default_routes: [
      { gateway: "lte1", interface: "lte1", distance: 1, via_lte: true },
      { gateway: "192.0.2.1", interface: "ether1", distance: 2, via_lte: false },
    ] }) })
    expect(html).toContain("Traffic is using LTE while a wired route also exists")
    expect(html).toContain("billed against the SIM")
  })

  it("leads with the LTE problem when the modem is not registered", () => {
    const html = render({ summary: summary({ modems: [{ ...modem, registration_status: "searching", running: false }] }) })
    expect(html).toContain("LTE is down: not registered (searching)")
  })

  it("does not call LTE down just because the running flag is missing", () => {
    const html = render({ summary: summary({ modems: [{ ...modem, running: false, registration_status: null, status: null }] }) })
    expect(html).toContain("LTE is up on Example Mobile")
    expect(html).not.toContain("LTE is down")
  })

  it("flags a dead tunnel while LTE itself is fine", () => {
    const s = summary()
    s.tunnels[0].peers[0].last_handshake_seconds = 4000
    const html = render({ summary: s })
    expect(html).toContain("LTE is up, but the WireGuard tunnel is down")
    expect(html).toContain("No recent handshake")
  })

  it("still shows stored usage when the device cannot be read", () => {
    const html = render({
      device: { id: 1, status: "offline", board: "LtAP mini", version: "7.16", host: "192.0.2.50", device_role: "OOB-lte" },
      summary: summary({ success: false, error: "Connection error: timed out", modems: [], tunnels: [], default_routes: [], romon_enabled: null }),
      resource: null, health: [],
    })
    expect(html).toContain("Device is offline")
    expect(html).toContain("Connection error: timed out")
    expect(html).toContain("1.50 GB")
    expect(html).toContain("Modem state is unavailable while the device cannot be read.")
  })

  it("explains itself before any usage has been collected", () => {
    const html = render({ summary: summary({ usage: {
      month: "2026-11", interfaces: [], lte_total_bytes: 0, projected_lte_bytes: null,
      collecting_since: null, last_sample_at: null, includes_live: false,
    } }) })
    expect(html).toContain("collection has not started yet")
    expect(html).toContain("the first reading only sets the starting point")
  })

  it("says when RoMON is off and when nothing was discovered", () => {
    const html = render({ summary: summary({ romon_enabled: false }), peers: [], peersDiscoveredAt: null })
    expect(html).toContain("RoMON is disabled on this device")
    expect(html).toContain("No neighbours recorded yet")
  })
})
