import { describe, expect, it } from "vitest"
import { DEVICE_ROLES, effectiveRole, hasSimpleView, roleClassLabel, roleFilterLabel, roleLabel, simpleViewKind, sortRoleFilterValues } from "@/lib/device-roles"

describe("device roles", () => {
  it("shows the NetBox role exactly as set, and nothing when the device has none", () => {
    expect(roleLabel({ device_role: "OOB-lte" })).toBe("OOB-lte")
    expect(roleLabel({ device_role: "Roof Switch" })).toBe("Roof Switch")
    expect(roleLabel({ device_role: "  " })).toBeNull()
    expect(roleLabel({ device_role: null })).toBeNull()
  })

  it("keeps the behaviour class available separately", () => {
    expect(roleClassLabel({ role: "ap" })).toBe("Access Point")
    expect(roleClassLabel({ role: "weird" })).toBe("weird")
    expect(roleClassLabel({ role: null })).toBeNull()
  })

  it("filters on the same display role the backend groups by", () => {
    expect(effectiveRole({ device_role: "Access Switch" })).toBe("Access Switch")
    expect(effectiveRole({ device_role: null })).toBeNull()
  })

  it("orders filter values by count with unassigned last", () => {
    expect(sortRoleFilterValues({ "Access Switch": 119, unassigned: 3, "OOB-lte": 9, router: 2, "access point": 144 }))
      .toEqual(["access point", "Access Switch", "OOB-lte", "router", "unassigned"])
    expect(sortRoleFilterValues({})).toEqual([])
  })

  it("labels filter values: NetBox names verbatim, one bucket for devices without a NetBox role", () => {
    expect(roleFilterLabel("Access Switch")).toBe("Access Switch")
    expect(roleFilterLabel("unassigned")).toBe("No NetBox role")
    expect(roleFilterLabel("all")).toBe("All roles")
    expect(DEVICE_ROLES.map((r) => r.value)).toEqual(["router", "switch", "ap", "cpe", "oob", "other"]) // behaviour classes, for Edit Device
  })

  it("offers a simple view to every class except other", () => {
    expect(hasSimpleView("ap")).toBe(true)
    expect(hasSimpleView("cpe")).toBe(true)
    expect(hasSimpleView("oob")).toBe(true)
    expect(hasSimpleView("switch")).toBe(true)
    expect(hasSimpleView("router")).toBe(true)
    expect(simpleViewKind("switch")).toBe("switch")
    expect(simpleViewKind("ap")).toBe("wifi")
    expect(simpleViewKind("cpe")).toBe("wifi")
    expect(simpleViewKind("oob")).toBe("oob")
    expect(simpleViewKind("router")).toBe("router")
    expect(simpleViewKind("other")).toBeNull()
    expect(hasSimpleView("other")).toBe(false)
    expect(hasSimpleView("router")).toBe(true)
    expect(hasSimpleView(null)).toBe(false)
  })
})
