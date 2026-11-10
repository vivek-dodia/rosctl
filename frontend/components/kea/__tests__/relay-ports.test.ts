import { describe, expect, it } from "vitest"
import { circuitShort, parseOnuCircuit, splitCircuit } from "@/components/kea/relay-ports"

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
  const onu = { pon: 1, onu: 10, onuMac: "f0:a7:31:a1:19:da", serial: "TPLG-31A119DA" }
  it("reads the five-field template (with the OLT MAC)", () => {
    expect(parseOnuCircuit("1-10-5c-e9-31-c6-75-3c-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toEqual({ ...onu, oltMac: "5c:e9:31:c6:75:3c" })
  })
  it("reads the four-field template", () => {
    expect(parseOnuCircuit("1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toEqual({ ...onu, oltMac: null })
    expect(parseOnuCircuit("8-127-F0-A7-31-A1-19-DA-ABCD12345678")).toEqual({ pon: 8, onu: 127, onuMac: "f0:a7:31:a1:19:da", serial: "ABCD12345678", oltMac: null })
  })
  it("ignores other circuit-ids", () => {
    for (const c of ["sfp-sfpplus2:50", "78:9a:18:b6:4a:9a", "0x00010001", "1-10-TPLG-31A119DA", "", null, undefined]) {
      expect(parseOnuCircuit(c)).toBeNull()
    }
  })
  it("has a one-line form", () => {
    expect(circuitShort("1-10-F0-A7-31-A1-19-DA-TPLG-31A119DA")).toBe("PON 1 · ONU 10 (TPLG-31A119DA)")
    expect(circuitShort("ether3:50")).toBe("port ether3:50")
  })
})
