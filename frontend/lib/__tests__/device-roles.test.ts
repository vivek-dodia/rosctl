import { describe, expect, it } from "vitest"
import { DEVICE_ROLES, effectiveRole, hasSimpleView, roleFilterLabel, roleLabel, sortRoleFilterValues } from "@/lib/device-roles"

describe("device roles", () => {
  it("shows the exact NetBox role when there is one, else the normalized class label", () => {
    expect(roleLabel({ role: "router", device_role: "OOB-lte" })).toBe("OOB-lte")
    expect(roleLabel({ role: "switch", device_role: "Roof Switch" })).toBe("Roof Switch")
    expect(roleLabel({ role: "ap", device_role: null })).toBe("Access Point")   // manual / inferred
    expect(roleLabel({ role: null, device_role: null })).toBeNull()
    // unknown normalized value is shown as-is rather than hidden
    expect(roleLabel({ role: "weird", device_role: null })).toBe("weird")
  })

  it("filters on the same display role the backend groups by", () => {
    expect(effectiveRole({ role: "switch", device_role: "Access Switch" })).toBe("Access Switch")
    expect(effectiveRole({ role: "cpe", device_role: null })).toBe("cpe")
    expect(effectiveRole({ role: null, device_role: null })).toBeNull()
  })

  it("orders filter values by count with unassigned last", () => {
    expect(sortRoleFilterValues({ "Access Switch": 119, unassigned: 3, "OOB-lte": 9, router: 2, "access point": 144 }))
      .toEqual(["access point", "Access Switch", "OOB-lte", "router", "unassigned"])
    expect(sortRoleFilterValues({})).toEqual([])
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
