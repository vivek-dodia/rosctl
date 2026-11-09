import { describe, expect, it } from "vitest"
import { DEVICE_ROLES, effectiveRole, hasSimpleView, roleFilterLabel, roleLabel } from "@/lib/device-roles"

describe("device roles", () => {
  it("labels normalized roles and falls back to the raw NetBox role", () => {
    expect(roleLabel({ role: "ap", device_role: null })).toBe("Access Point")
    expect(roleLabel({ role: null, device_role: "Core Switch" })).toBe("Core Switch")
    expect(roleLabel({ role: null, device_role: null })).toBeNull()
    // unknown normalized value is shown as-is rather than hidden
    expect(roleLabel({ role: "weird", device_role: "x" })).toBe("weird")
  })

  it("filters on the normalized role only, so the list agrees with the dashboard", () => {
    expect(effectiveRole({ role: "cpe" })).toBe("cpe")
    expect(effectiveRole({ role: null })).toBeNull()
  })

  it("has a label for every role and the unassigned pseudo-role", () => {
    for (const r of DEVICE_ROLES) expect(roleFilterLabel(r.value)).toBe(r.label)
    expect(roleFilterLabel("unassigned")).toBe("Unassigned")
    expect(roleFilterLabel("mystery")).toBe("mystery")
  })

  it("offers the simple view to APs and CPEs only", () => {
    expect(hasSimpleView("ap")).toBe(true)
    expect(hasSimpleView("cpe")).toBe(true)
    expect(hasSimpleView("router")).toBe(false)
    expect(hasSimpleView(null)).toBe(false)
  })
})
