import { describe, expect, it } from "vitest"
import type { PortHost, SwitchPort } from "@/lib/api"
import {
  faceplateSize, isSlowLink, layoutFaceplate, linkSummary, opticSummary, poeSummary, portConnection, portLabel, portTone, slowLinkNote, vlanSummary,
} from "@/lib/switch-view"

export function port(extra: Partial<SwitchPort> = {}): SwitchPort {
  return {
    name: "ether1", default_name: "ether1", kind: "rj45", number: 1, lanes: [], comment: null, disabled: false, running: true,
    status: "link-ok", rate: "1Gbps", rate_mbps: 1000, max_rate_mbps: 1000, full_duplex: true, link_downs: 0,
    last_link_up: null, last_link_down: null, rx_bytes: 0, tx_bytes: 0, rx_errors: 0, tx_errors: 0,
    pvid: 1002, mode: "access", tagged_vlans: [], stp_role: null, is_uplink: false, poe: null, sfp: null,
    neighbor: null, hosts_count: 0, hosts: [], issues: [], ...extra,
  }
}
const host = (extra: Partial<PortHost> = {}): PortHost => ({
  mac_address: "02:00:00:00:00:0A", vendor: null, hostname: null, ip_address: null, lease_id: null,
  device_id: null, device_name: null, device_role: null, ...extra,
})
const copper = (n: number) => port({ name: `ether${n}`, number: n })
const cage = (n: number) => port({ name: `sfp-sfpplus${n}`, kind: "sfp+", number: n })

describe("portTone", () => {
  it("ranks the states", () => {
    expect(portTone(port())).toBe("up")
    expect(portTone(port({ running: false }))).toBe("down")
    expect(portTone(port({ rate: "100Mbps", rate_mbps: 100 }))).toBe("slow")
    expect(portTone(port({ issues: ["7 receive errors since boot"] }))).toBe("issue")
    expect(portTone(port({ disabled: true, issues: ["x"] }))).toBe("disabled")
  })
  it("does not call a 1G optic in a 10G cage slow", () => {
    expect(portTone(port({ kind: "sfp+", rate_mbps: 1000, max_rate_mbps: 10000 }))).toBe("up")
  })
  it("gives a 100 Mbps link on a gigabit port its own orange state with a reason", () => {
    const slow = port({ rate: "100Mbps", rate_mbps: 100 })
    expect(isSlowLink(slow)).toBe(true)
    expect(portTone(slow)).toBe("slow")
    expect(slowLinkNote(slow)).toBe("Linked at 100Mbps on a port that can do more: usually a bad cable, or a device that only supports 100Mbps")
    expect(slowLinkNote(port())).toBeNull()
    expect(isSlowLink(port({ rate: "100Mbps", rate_mbps: 100, running: false }))).toBe(false)
    // A real fault on the same port still wins
    expect(portTone(port({ rate: "100Mbps", rate_mbps: 100, issues: ["7 receive errors since boot"] }))).toBe("issue")
  })
})

describe("layoutFaceplate", () => {
  const nums = (c: { top: SwitchPort | null; bottom: SwitchPort | null }) => [c.top?.number ?? null, c.bottom?.number ?? null]

  it("stacks 24 copper ports the MikroTik way: odd at the bottom, even on top, from the left", () => {
    const ports = [cage(2), ...Array.from({ length: 24 }, (_, i) => copper(24 - i)), cage(1)]
    const layout = layoutFaceplate(ports)
    expect(layout.copperRows).toBe(2)
    expect(layout.copper).toHaveLength(12)
    expect(nums(layout.copper[0])).toEqual([2, 1])       // port 2 above port 1
    expect(nums(layout.copper[1])).toEqual([4, 3])
    expect(nums(layout.copper[11])).toEqual([24, 23])
    expect(layout.opticRows).toBe(1)
    expect(layout.optics.map((c) => [c.top, c.bottom?.name])).toEqual([[null, "sfp-sfpplus1"], [null, "sfp-sfpplus2"]])
  })
  it("keeps 8 copper ports in one row", () => {
    const layout = layoutFaceplate(Array.from({ length: 8 }, (_, i) => copper(i + 1)))
    expect(layout.copperRows).toBe(1)
    expect(layout.copper.map((c) => c.bottom?.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(layout.copper.every((c) => c.top === null)).toBe(true)
  })
  it("stacks more than four cages; a leftover odd port stays on the bottom row", () => {
    const layout = layoutFaceplate(Array.from({ length: 5 }, (_, i) => cage(i + 1)))
    expect(layout.opticRows).toBe(2)
    expect(layout.optics.map(nums)).toEqual([[2, 1], [4, 3], [null, 5]])
  })
  it("lays out a 48-port switch: compact, cages grouped by family, QSFP labelled apart", () => {
    const qsfp = (n: number) => port({ name: `qsfpplus${n}`, kind: "qsfp", number: n, lanes: [`qsfpplus${n}-1`] })
    const ports = [qsfp(2), cage(3), ...Array.from({ length: 49 }, (_, i) => copper(i + 1)), cage(1), qsfp(1), cage(4), cage(2)]
    const layout = layoutFaceplate(ports)
    expect(layout.copper).toHaveLength(25)                 // 24 pairs plus the management port
    expect(nums(layout.copper[23])).toEqual([48, 47])
    expect(nums(layout.copper[24])).toEqual([null, 49])    // ether49 sits alone on the bottom row
    expect(faceplateSize(layout)).toBe("sm")
    expect(faceplateSize(layoutFaceplate(Array.from({ length: 24 }, (_, i) => copper(i + 1))))).toBe("md")
    // SFP+ 1-4 first, then the two QSFP cages: no interleaving, no repeated labels
    const flat = layout.optics.flatMap((c) => [c.bottom, c.top]).filter((p): p is SwitchPort => p !== null)
    expect(flat.map(portLabel)).toEqual(["1", "2", "3", "4", "Q1", "Q2"])
  })
  it("puts ports without a number last, by name", () => {
    const layout = layoutFaceplate([port({ name: "uplink", kind: "other", number: null }), cage(1)])
    expect(layout.optics.map((c) => c.bottom?.name)).toEqual(["sfp-sfpplus1", "uplink"])
    expect(portLabel(layout.optics[1].bottom!)).toBe("uplink")
    expect(portLabel(copper(7))).toBe("7")
  })
})

describe("portConnection", () => {
  it("names a neighbouring switch and its far port", () => {
    const c = portConnection(port({ neighbor: {
      identity: "site.SW01", board: "CRS326-24G-2S+", version: "7.21.3", mac_address: "02:AA:00:00:00:01", address: null,
      remote_port: "sfp-sfpplus2", discovered_by: "lldp", device_id: 7, device_name: "site.SW01",
    }, hosts_count: 184 }))
    expect(c).toEqual({ title: "site.SW01", detail: "CRS326-24G-2S+ · its port sfp-sfpplus2", deviceId: 7, kind: "switch" })
  })
  it("names a single device from rosctl, its lease, its vendor or its MAC", () => {
    expect(portConnection(port({ hosts_count: 1, hosts: [host({ device_id: 22, device_name: "site.AP02", device_role: "access point", ip_address: "10.44.2.41" })] })))
      .toEqual({ title: "site.AP02", detail: "access point · 10.44.2.41", deviceId: 22, kind: "device" })
    expect(portConnection(port({ hosts_count: 1, hosts: [host({ hostname: "living-room-tv", vendor: "Samsung" })] })).title).toBe("living-room-tv")
    expect(portConnection(port({ hosts_count: 1, hosts: [host({ vendor: "TP-Link Systems Inc." })] }))).toMatchObject({ title: "TP-Link Systems Inc.", detail: null })
    expect(portConnection(port({ hosts_count: 1, hosts: [host()] })).title).toBe("02:00:00:00:00:0A")
  })
  it("summarises several devices, leading with a managed one", () => {
    expect(portConnection(port({ hosts_count: 3, hosts: [host(), host(), host()] }))).toMatchObject({ title: "3 devices", kind: "many" })
    expect(portConnection(port({ hosts_count: 3, hosts: [host({ device_id: 5, device_name: "site.AP01" }), host()] })))
      .toMatchObject({ title: "site.AP01 and 2 more", deviceId: 5 })
  })
  it("says nothing when nothing is known", () => {
    expect(portConnection(port())).toEqual({ title: null, detail: null, deviceId: null, kind: "none" })
  })
})

describe("summaries", () => {
  it("describes VLAN membership", () => {
    expect(vlanSummary(port())).toBe("Access · VLAN 1002")
    expect(vlanSummary(port({ mode: "trunk", pvid: 1, tagged_vlans: [10, 30, 50, 1002] }))).toBe("Trunk · VLAN 10, 30, 50, 1002")
    expect(vlanSummary(port({ mode: "trunk", pvid: 99, tagged_vlans: [1, 2, 3, 4, 5, 6, 7, 8] }))).toBe("Trunk · VLAN 1, 2, 3, 4, 5, 6 +2 · native 99")
    expect(vlanSummary(port({ mode: null, pvid: null }))).toBeNull()
  })
  it("describes the link", () => {
    expect(linkSummary(port())).toBe("1Gbps")
    expect(linkSummary(port({ full_duplex: false }))).toBe("1Gbps half duplex")
    expect(linkSummary(port({ running: false }))).toBe("No link")
    expect(linkSummary(port({ disabled: true }))).toBe("Disabled")
  })
  it("describes PoE", () => {
    expect(poeSummary(port())).toBeNull()
    expect(poeSummary(port({ poe: { mode: "auto-on", status: "powered-on", watts: 5.6, voltage: 28.3, current_ma: 199 } }))).toBe("Powering 5.6 W at 28.3 V")
    expect(poeSummary(port({ poe: { mode: "auto-on", status: "waiting-for-load", watts: null, voltage: null, current_ma: null } }))).toBe("PoE ready, nothing drawing power")
    expect(poeSummary(port({ poe: { mode: "auto-on", status: "short-circuit", watts: null, voltage: null, current_ma: null } }))).toBe("PoE short-circuit")
  })
  it("describes an optic", () => {
    const base = { present: true, vendor: "6COM", part_number: "6C-SFP+-LR", serial: null, wavelength_nm: 1310, temperature_c: 42, tx_power_dbm: -2.085, rx_power_dbm: -3.347, rx_loss: false, tx_fault: false }
    expect(opticSummary(port({ sfp: base }))).toBe("6COM 6C-SFP+-LR · RX -3.3 dBm / TX -2.1 dBm · 42 °C")
    expect(opticSummary(port({ sfp: { ...base, vendor: "OEM", part_number: "GLC-SX-MMD", temperature_c: null, tx_power_dbm: null, rx_power_dbm: null } })))
      .toBe("OEM GLC-SX-MMD · no optical diagnostics")
    expect(opticSummary(port({ sfp: { ...base, present: false } }))).toBe("Empty cage")
    expect(opticSummary(port())).toBeNull()
  })
})
