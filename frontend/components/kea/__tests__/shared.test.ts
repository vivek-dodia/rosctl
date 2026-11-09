import { describe, expect, it } from "vitest"
import type { KeaPrefix } from "@/lib/api"
import { MISPLACED_LABEL, VENDOR_CLASS_LABEL, facilityOf, utilizationTitle, utilizationTone } from "@/components/kea/shared"

function prefix(overrides: Partial<KeaPrefix> = {}): KeaPrefix {
  return {
    id: 1, netbox_prefix_id: 1, prefix: "100.65.55.0/24", site_name: "000007", site_id: null, role_slug: "cgnat",
    status: "active", description: null, vlan: null, is_container: false, total_addresses: 254,
    kea_subnet_id: 55, pool_size: 210, assigned_addresses: 128, declined_addresses: 0,
    active_leases: 128, mikrotik_leases: 0, utilization: 61.0, prefix_utilization: 50.4, last_synced_at: null,
    ...overrides,
  }
}

describe("facilityOf", () => {
  it("reads the facility code from the VLAN name first", () => {
    expect(facilityOf({ vlan: "000007.055.vlanCX (1055)", description: "Facility 999" })).toBe("055")
  })
  it("falls back to the description", () => {
    expect(facilityOf({ vlan: null, description: "Customer - Facility 010 - 1474 Park Pl" })).toBe("010")
    expect(facilityOf({ vlan: "cx-uplink", description: "facility 7" })).toBe("7")
  })
  it("returns null when neither carries it", () => {
    expect(facilityOf({ vlan: null, description: "NYCHA customer supernet" })).toBeNull()
  })
})

describe("utilizationTone", () => {
  it("steps at 70 and 90 percent", () => {
    expect(utilizationTone(0)).toBe("bg-emerald-500")
    expect(utilizationTone(69.9)).toBe("bg-emerald-500")
    expect(utilizationTone(70)).toBe("bg-yellow-500")
    expect(utilizationTone(90)).toBe("bg-red-500")
  })
})

describe("utilizationTitle", () => {
  it("explains the pool-based figure and the prefix fallback", () => {
    const t = utilizationTitle(prefix())
    expect(t).toContain("128 active ÷ 210 pool addresses")
    expect(t).toContain("Kea subnet 55")
    expect(t).toContain("50.4% of the 254-host prefix")
    expect(t).not.toContain("Kea reports") // assigned == active: no cross-check line
  })
  it("mentions Kea's counter only when it disagrees, and declines when present", () => {
    const t = utilizationTitle(prefix({ assigned_addresses: 130, declined_addresses: 2 }))
    expect(t).toContain("Kea reports 130 assigned")
    expect(t).toContain("2 declined")
  })
  it("says so when the prefix has no Kea subnet", () => {
    expect(utilizationTitle(prefix({ pool_size: null, kea_subnet_id: null, assigned_addresses: null }))).toContain("no Kea subnet")
  })
})

describe("labels", () => {
  it("cover every vendor class and misplaced reason", () => {
    expect(Object.keys(VENDOR_CLASS_LABEL).sort()).toEqual(["known", "mikrotik", "randomized", "unknown"])
    expect(Object.keys(MISPLACED_LABEL).sort()).toEqual(["adopted_device", "ap_hostname", "netbox_device"])
  })
})
