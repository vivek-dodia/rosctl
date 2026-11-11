import type { Device } from "@/lib/api"

export type DeviceRole = "router" | "switch" | "ap" | "cpe" | "oob" | "other"

export const DEVICE_ROLES: { value: DeviceRole; label: string; description: string }[] = [
  { value: "router", label: "Router", description: "Core, edge or gateway router" },
  { value: "switch", label: "Switch", description: "CRS/CSS or other switching device" },
  { value: "ap", label: "Access Point", description: "WiFi access point (cAP, hAP, wAP…)" },
  { value: "cpe", label: "CPE", description: "Customer premises device" },
  { value: "oob", label: "OOB / LTE", description: "Out-of-band management box with an LTE uplink" },
  { value: "other", label: "Other", description: "Anything else" },
]

const LABELS: Record<string, string> = Object.fromEntries(DEVICE_ROLES.map((r) => [r.value, r.label]))

export const NO_NETBOX_ROLE_LABEL = "No NetBox role"

/**
 * What the UI shows as the device's role: its NetBox role name exactly as set in NetBox (Kea
 * imports carry "Access Point"/"CPE"), or null when the device has none. The normalized `role`
 * class is never shown; it only drives behaviour (Simple view, ping cadence).
 */
export function roleLabel(device: Pick<Device, "device_role">): string | null {
  const name = device.device_role?.trim()
  return name ? name : null
}

/** Label of the behaviour class (Router / Switch / Access Point / CPE / Other), for places that explain it. */
export function roleClassLabel(device: Pick<Device, "role">): string | null {
  return device.role ? (LABELS[device.role] ?? device.role) : null
}

/** The value the devices list / dashboard filter on; matches the backend's display role. */
export function effectiveRole(device: Pick<Device, "device_role">): string | null {
  return roleLabel(device)
}

/** Label for a filter value: "all", the "unassigned" bucket, or a NetBox role name verbatim. */
export function roleFilterLabel(value: string): string {
  if (value === "unassigned") return NO_NETBOX_ROLE_LABEL
  if (value === "all") return "All roles"
  return value
}

/** Sort filter values for a dropdown: by count (desc) then name, with "unassigned" last. */
export function sortRoleFilterValues(counts: Record<string, number>): string[] {
  return Object.keys(counts)
    .filter((k) => k !== "unassigned")
    .sort((a, b) => (counts[b] - counts[a]) || roleFilterLabel(a).localeCompare(roleFilterLabel(b)))
    .concat(counts.unassigned ? ["unassigned"] : [])
}

/** Roles that get the simplified (eero-style) device view. */
export function hasSimpleView(role: string | null | undefined): boolean {
  return simpleViewKind(role) !== null
}

export type SimpleViewKind = "wifi" | "oob" | "switch" | "router"

/** Which Simple dashboard a role opens: WiFi for APs and CPEs, LTE for OOB boxes, the front panel for switches, uplinks and routing for routers. */
export function simpleViewKind(role: string | null | undefined): SimpleViewKind | null {
  if (role === "ap" || role === "cpe") return "wifi"
  if (role === "oob") return "oob"
  if (role === "switch") return "switch"
  if (role === "router") return "router"
  return null
}

export type DeviceViewMode = "simple" | "advanced"

const VIEW_MODE_KEY = (deviceId: number) => `rosctl_view_mode_${deviceId}`

export function loadViewMode(deviceId: number): DeviceViewMode | null {
  try {
    const v = localStorage.getItem(VIEW_MODE_KEY(deviceId))
    return v === "simple" || v === "advanced" ? v : null
  } catch {
    return null
  }
}

export function saveViewMode(deviceId: number, mode: DeviceViewMode): void {
  try {
    localStorage.setItem(VIEW_MODE_KEY(deviceId), mode)
  } catch {
    // storage unavailable (private mode, etc.) — preference just won't persist
  }
}
