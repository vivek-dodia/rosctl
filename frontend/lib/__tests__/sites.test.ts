import { describe, expect, it } from "vitest"
import type { Site } from "@/lib/api"
import { filterAndSortSites } from "@/lib/sites"

const site = (over: Partial<Site>): Site => ({
  id: 1, name: "site", description: null, location: null, device_count: 0, online_count: 0, offline_count: 0,
  router_device_id: null, router_device_name: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z", ...over,
})
const sites = [
  site({ id: 1, name: "000021", location: "Bronx", device_count: 4, offline_count: 0, created_at: "2026-03-01T00:00:00Z" }),
  site({ id: 2, name: "000008", location: null, device_count: 12, offline_count: 2, router_device_name: "000008.R1" }),
  site({ id: 3, name: "000007", location: "Essex St", description: "NYCHA houses", device_count: 7, offline_count: 1 }),
]
const names = (list: Site[]) => list.map((s) => s.name)

describe("filterAndSortSites", () => {
  it("sorts by name", () => {
    expect(names(filterAndSortSites(sites, "", "name", "asc"))).toEqual(["000007", "000008", "000021"])
    expect(names(filterAndSortSites(sites, "", "name", "desc"))).toEqual(["000021", "000008", "000007"])
  })
  it("sorts by device and offline counts", () => {
    expect(names(filterAndSortSites(sites, "", "devices", "desc"))).toEqual(["000008", "000007", "000021"])
    expect(names(filterAndSortSites(sites, "", "offline", "desc"))).toEqual(["000008", "000007", "000021"])
  })
  it("keeps sites without a location last", () => {
    expect(names(filterAndSortSites(sites, "", "location", "asc"))).toEqual(["000021", "000007", "000008"])
    expect(names(filterAndSortSites(sites, "", "location", "desc"))).toEqual(["000007", "000021", "000008"])
  })
  it("matches every word against name, location, description and router", () => {
    expect(names(filterAndSortSites(sites, "essex", "name", "asc"))).toEqual(["000007"])
    expect(names(filterAndSortSites(sites, "nycha 0007", "name", "asc"))).toEqual(["000007"])
    expect(names(filterAndSortSites(sites, "R1", "name", "asc"))).toEqual(["000008"])
    expect(filterAndSortSites(sites, "nowhere", "name", "asc")).toEqual([])
  })
  it("does not reorder the list it was given", () => {
    filterAndSortSites(sites, "", "name", "asc")
    expect(names(sites)).toEqual(["000021", "000008", "000007"])
  })
})
