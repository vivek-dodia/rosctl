import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { SwitchPort, SwitchSummary } from "@/lib/api"
import { SwitchDashboardView, type SwitchDashboardViewProps } from "@/components/simple-view/switch-dashboard"

function port(extra: Partial<SwitchPort> = {}): SwitchPort {
  return {
    name: "ether1", default_name: "ether1", kind: "rj45", number: 1, lanes: [], comment: null, disabled: false, running: false,
    status: "no-link", rate: null, rate_mbps: null, max_rate_mbps: 1000, full_duplex: null, link_downs: 0,
    last_link_up: null, last_link_down: null, rx_bytes: 0, tx_bytes: 0, rx_errors: 0, tx_errors: 0,
    pvid: 1002, mode: "access", tagged_vlans: [], stp_role: null, is_uplink: false, poe: null, sfp: null,
    neighbor: null, hosts_count: 0, hosts: [], issues: [], ...extra,
  }
}
const up = { running: true, status: "link-ok", rate: "1Gbps", rate_mbps: 1000, full_duplex: true }

function summary(ports: SwitchPort[], extra: Partial<SwitchSummary> = {}): SwitchSummary {
  return {
    success: true, error: null, fetched_at: "2026-11-11T00:00:00Z", model: "CRS112-8P-4S", ports,
    ports_up: ports.filter((p) => p.running).length, ports_total: ports.length, hosts_total: 2,
    has_poe: true, poe_watts: 11.1, poe_ports_powered: 2, uplinks: ports.filter((p) => p.is_uplink).map((p) => p.name),
    health: { temperature_c: 37, psu_voltages: { psu1: 28.5, psu2: 0 }, fans: {} }, ...extra,
  }
}

const PORTS: SwitchPort[] = [
  port({ ...up, name: "ether1", number: 1, hosts_count: 1, poe: { mode: "auto-on", status: "powered-on", watts: 5.6, voltage: 28.3, current_ma: 199 },
    hosts: [{ mac_address: "02:00:00:00:00:0A", vendor: "MikroTik", hostname: "ap01", ip_address: "10.44.2.41", lease_id: 9, device_id: 22, device_name: "site.AP01", device_role: "access point" }] }),
  port({ name: "ether2", number: 2, poe: { mode: "auto-on", status: "waiting-for-load", watts: null, voltage: null, current_ma: null } }),
  port({ ...up, name: "ether3", number: 3, rate: "100Mbps", rate_mbps: 100 }),
  port({ ...up, name: "sfp9", default_name: "sfp9", kind: "sfp", number: 9, mode: "trunk", pvid: 1, tagged_vlans: [10, 30], is_uplink: true, stp_role: "root-port", hosts_count: 184,
    sfp: { present: true, vendor: "OEM", part_number: "GLC-SX-MMD", serial: null, wavelength_nm: 850, temperature_c: null, tx_power_dbm: null, rx_power_dbm: null, rx_loss: false, tx_fault: false },
    neighbor: { identity: "site.SW02", board: "CRS326-24G-2S+", version: "7.21.3", mac_address: "02:AA:00:00:00:01", address: null, remote_port: "sfp-sfpplus2", discovered_by: "lldp", device_id: 15, device_name: "site.SW02" } }),
  port({ name: "sfp10", default_name: "sfp10", kind: "sfp", number: 10, sfp: { present: false, vendor: null, part_number: null, serial: null, wavelength_nm: null, temperature_c: null, tx_power_dbm: null, rx_power_dbm: null, rx_loss: null, tx_fault: null } }),
]

function render(props: Partial<SwitchDashboardViewProps> = {}) {
  return renderToStaticMarkup(
    <SwitchDashboardView
      device={{ id: 1, status: "online", board: "CRS112-8P-4S", version: "7.20.8", host: "192.0.2.60", device_role: "POE Switch" }}
      summary={summary(PORTS)}
      resource={{ uptime: "5d10h", version: "7.20.8 (long-term)", cpu_load: "28" }}
      firmware={null}
      selected={null}
      onSelect={() => {}}
      onOpenAdvanced={() => {}}
      {...props}
    />,
  )
}

describe("SwitchDashboardView", () => {
  it("draws every port and the headline figures", () => {
    const html = render()
    expect(html).toContain("POE Switch")
    expect(html).toContain("CRS112-8P-4S")
    for (const name of ["ether1", "ether2", "ether3", "sfp9", "sfp10"]) expect(html).toContain(`aria-label="${name}:`)
    expect(html).toContain("3 / 5")
    expect(html).toContain("11.1 W")
    expect(html).toContain("2 ports powering a device")
  })

  it("shows a 100 Mbps link in orange with the reason, not as a fault", () => {
    const html = render()
    expect(html).toContain("1 port is linked below full speed")
    expect(html).toContain("Linked at 100Mbps on a port that can do more: usually a bad cable")
    expect(html).toContain('aria-label="ether3: Connected below full speed"')
    expect(html).toContain("bg-orange-400")
    expect(html).not.toContain("needs attention")
  })

  it("leads with a real fault when there is one", () => {
    const ports = PORTS.map((p) => (p.name === "ether1" ? { ...p, issues: ["7 receive errors since boot"] } : p))
    const html = render({ summary: summary(ports) })
    expect(html).toContain("2 ports need attention")      // the fault plus the slow link, as in the tile
    expect(html).toContain("7 receive errors since boot")
  })

  it("says what is connected, and links to managed devices only from the pinned panel", () => {
    const html = render({ selected: "ether1" })
    expect(html).toContain("site.AP01")
    expect(html).toContain("Powering 5.6 W at 28.3 V")
    expect(html).toContain('href="/devices/22"')
    expect(html).toContain("Open site.AP01 in rosctl")
  })

  it("describes the uplink by its neighbour, not by the addresses behind it", () => {
    const html = render()
    expect(html).toContain("sfp9 to site.SW02")
    expect(html).toContain("184 addresses reached through this link")
    expect(html).toContain("OEM GLC-SX-MMD · no optical diagnostics")
    expect(html).toContain("Empty cage")
  })

  it("reports a down uplink first", () => {
    const ports = PORTS.map((p) => (p.name === "sfp9" ? { ...p, running: false, rate: null } : p))
    expect(render({ summary: summary(ports) })).toContain("The uplink is down")
  })

  it("shows a problems tile instead of PoE on a switch without PoE", () => {
    const ports = PORTS.map((p) => ({ ...p, poe: null, issues: [], ...(p.name === "ether3" ? { rate: "1Gbps", rate_mbps: 1000 } : {}) }))
    const html = render({ summary: summary(ports, { has_poe: false, poe_watts: null, poe_ports_powered: 0 }) })
    expect(html).toContain("All ports look healthy")
    expect(html).toContain("no port problems")
    expect(html).not.toContain("PoE delivered")
  })

  it("explains itself when the switch cannot be read", () => {
    const html = render({
      device: { id: 1, status: "offline", board: "CRS112-8P-4S", version: "7.20.8", host: "192.0.2.60", device_role: "POE Switch" },
      summary: summary([], { success: false, error: "Connection error: timed out" }),
      resource: null,
    })
    expect(html).toContain("Device is offline")
    expect(html).toContain("Connection error: timed out")
    expect(html).not.toContain("Front panel")
  })
})
