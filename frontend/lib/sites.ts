import type { Site } from "@/lib/api"

export type SiteSortKey = "name" | "location" | "devices" | "offline" | "created"

/** Sites whose name, location or description contain every word of the search, in the chosen order. */
export function filterAndSortSites(sites: Site[], search: string, key: SiteSortKey, dir: "asc" | "desc"): Site[] {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = (site: Site) => {
    const text = [site.name, site.location, site.description, site.router_device_name].filter(Boolean).join(" ").toLowerCase()
    return words.every((word) => text.includes(word))
  }
  const byName = (a: Site, b: Site) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  const compare: Record<SiteSortKey, (a: Site, b: Site) => number> = {
    name: byName,
    // Sites without a location go last whichever way the column is sorted
    location: (a, b) => (a.location ?? "").localeCompare(b.location ?? "", undefined, { sensitivity: "base" }),
    devices: (a, b) => a.device_count - b.device_count,
    offline: (a, b) => a.offline_count - b.offline_count,
    created: (a, b) => a.created_at.localeCompare(b.created_at),
  }
  const sign = dir === "asc" ? 1 : -1
  return sites.filter(matches).sort((a, b) => {
    if (key === "location" && !a.location !== !b.location) return a.location ? -1 : 1
    return sign * compare[key](a, b) || byName(a, b)
  })
}
