import { describe, expect, it } from "vitest"
import { splitCircuit } from "@/components/kea/relay-ports"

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
  })
  it("handles null", () => {
    expect(splitCircuit(null)).toEqual([null, null])
  })
})
