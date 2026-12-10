import { describe, expect, it } from "vitest"
import { circuitShort, onuDetail, parseOnuCircuit, splitCircuit } from "@/components/kea/relay-ports"
import { relaySearches } from "@/components/kea/lease-table"

describe("splitCircuit", () => {
  it("splits MikroTik port:vlan circuit-ids", () => {
    expect(splitCircuit("sfp-sfpplus2:50")).toEqual(["sfp-sfpplus2", "50"])
    expect(splitCircuit("ether3:1055")).toEqual(["ether3", "1055"])
  })
  it("keeps the last colon as the VLAN separator in longer vendor formats", () => {
    expect(splitCircuit("000007.076.SW01 eth 0/14:1076")).toEqual(["000007.076.SW01 eth 0/14", "1076"])
  })
  it("leaves values without a numeric suffix whole", () => {
    expect(splitCircuit("ether12")).toEqual(["ether12", null])
    expect(splitCircuit("0x04f41c8f9459")).toEqual(["0x04f41c8f9459", null])
    expect(splitCircuit("a:b")).toEqual(["a:b", null])
    expect(splitCircuit("78:9a:18:b6:4a:10")).toEqual(["78:9a:18:b6:4a:10", null])
  })
  it("handles null", () => {
    expect(splitCircuit(null)).toEqual([null, null])
  })
})

describe("parseOnuCircuit", () => {
  const onu = { pon: 1, onu: 10, onuMac: "f0:a7:31:a1:19:da", serial: "TPLG-31A119DA", oltMac: null, oltName: null }
  it("reads the OLT MAC template", () => {
    expect(parseOnuCircuit("1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toEqual({ ...onu, oltMac: "5c:e9:31:c6:75:3c" })
  })
  it("reads the OLT name template", () => {
    expect(parseOnuCircuit("3-3-000005.001.OLT02-24-2F-D0-38-05-82-TPLG-D0380582")).toEqual(
      { pon: 3, onu: 3, onuMac: "24:2f:d0:38:05:82", serial: "TPLG-D0380582", oltMac: null, oltName: "000005.001.OLT02" })
    expect(parseOnuCircuit("6-0-site-a-OLT-02-F0-A7-31-A1-20-0C-TPLG-31A1200C")).toMatchObject({ pon: 6, onu: 0, oltName: "site-a-OLT-02", onuMac: "f0:a7:31:a1:20:0c" })
  })
  it("reads the template without an OLT field", () => {
    expect(parseOnuCircuit("1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toEqual(onu)
    expect(parseOnuCircuit("8-127-F0-A7-31-A1-19-DA-HWTC-1A2B3C4D")).toMatchObject({ pon: 8, onu: 127, serial: "HWTC-1A2B3C4D", oltMac: null, oltName: null })
  })
  it("accepts an ONU that reports no MAC", () => {
    expect(parseOnuCircuit("4-31-5c-e9-31-c6-74-4e--TPLG-5F2014D6")).toEqual(
      { pon: 4, onu: 31, onuMac: null, serial: "TPLG-5F2014D6", oltMac: "5c:e9:31:c6:74:4e", oltName: null })
    expect(parseOnuCircuit("4-31-000005.001.OLT02--TPLG-5F2014D6")).toMatchObject({ onuMac: null, oltName: "000005.001.OLT02", oltMac: null })
    expect(parseOnuCircuit("4-31--TPLG-5F2014D6")).toMatchObject({ onuMac: null, oltName: null, oltMac: null, serial: "TPLG-5F2014D6" })
    expect(onuDetail(parseOnuCircuit("4-31--TPLG-5F2014D6")!)).toBe("TPLG-5F2014D6")
  })
  it("ignores other circuit-ids", () => {
    for (const c of ["sfp-sfpplus2:50", "78:9a:18:b6:4a:9a", "0x00010001", "1-10-TPLG", "8-127-F0-A7-31-A1-19-DA-ABCD12345678", "000007.076.SW01 eth 0/14:1076", "", null, undefined]) {
      expect(parseOnuCircuit(c)).toBeNull()
    }
  })
  it("has a one-line form", () => {
    expect(circuitShort("1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toBe("PON 1 · ONU 10 (TPLG-31A119DA)")
    expect(circuitShort("ether3:50")).toBe("port ether3:50")
  })
})

describe("relaySearches", () => {
  it("searches an ONU by OLT, PON and ONU id", () => {
    expect(relaySearches("3-7-000005.001.OLT02-F0-A7-31-A1-1D-7E-TPLG-31A11D7E", "5c:e9:31:c6:74:4e"))
      .toEqual({ port: "000005.001.OLT02 pon 3 onu 7", relay: "000005.001.OLT02" })
    expect(relaySearches("1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA", "5c:e9:31:c6:75:3c"))
      .toEqual({ port: "5c:e9:31:c6:75:3c pon 1 onu 10", relay: "5c:e9:31:c6:75:3c" })
  })
  it("searches a switch port by relay, port and VLAN", () => {
    expect(relaySearches("sfp-sfpplus2:50", "02:00:00:aa:bb:cc")).toEqual({ port: "02:00:00:aa:bb:cc sfp-sfpplus2 vlan 50", relay: "02:00:00:aa:bb:cc" })
    expect(relaySearches("ether12", null)).toEqual({ port: "ether12", relay: null })
  })
  it("has nothing to search without option 82", () => {
    expect(relaySearches(null, null)).toEqual({ port: null, relay: null })
  })
})
