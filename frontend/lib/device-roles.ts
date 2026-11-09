import type { Device } from "@/lib/api"

export type DeviceRole = "router" | "switch" | "ap" | "cpe" | "other"

export const DEVICE_ROLES: { value: DeviceRole; label: string; description: string }[] = [
  { value: "router", label: "Router", description: "Core, edge or gateway router" },
  { value: "switch", label: "Switch", description: "CRS/CSS or other switching device" },
  { value: "ap", label: "Access Point", description: "WiFi access point (cAP, hAP, wAP…)" },
  { value: "cpe", label: "CPE", description: "Customer premises device" },
  { value: "other", label: "Other", description: "Anything else" },
]

const LABELS: Record<string, string> = Object.fromEntries(DEVICE_ROLES.map((r) => [r.value, r.label]))

/**
 * What the UI shows as the device's role: the exact NetBox role name when the device has one
 * (or the Kea import's label), else the normalized class label for devices set by hand or
 * inferred from the board. The normalized `role` itself only drives behaviour (Simple view,
 * ping cadence) and is not shown.
 */
export function roleLabel(device: Pick<Device, "role" | "device_role">): string | null {
  if (device.device_role) return device.device_role
  if (device.role) return LABELS[device.role] ?? device.role
  return null
}

/** The value the devices list / dashboard filter on; matches the backend's display role. */
export function effectiveRole(device: Pick<Device, "role" | "device_role">): string | null {
  return device.device_role ?? device.role ?? null
}

/** Label for a filter value: a normalized class key, the pseudo-role "unassigned", or a NetBox name verbatim. */
export function roleFilterLabel(value: string): string {
  if (value === "unassigned") return "Unassigned"
  if (value === "all") return "All roles"
  return LABELS[value] ?? value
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
  return role === "ap" || role === "cpe"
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
