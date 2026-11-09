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

/** Human label for a normalized role; falls back to the raw NetBox role text. */
export function roleLabel(device: Pick<Device, "role" | "device_role">): string | null {
  if (device.role) return LABELS[device.role] ?? device.role
  return device.device_role || null
}

/**
 * Normalized role for filtering. Uses `role` only, so the devices list agrees with the
 * dashboard's server-side filter (NetBox role names are mapped into `role` by the backend).
 */
export function effectiveRole(device: Pick<Device, "role">): string | null {
  return device.role ?? null
}

/** Label for a filter value, including the pseudo-role "unassigned". */
export function roleFilterLabel(value: string): string {
  if (value === "unassigned") return "Unassigned"
  return LABELS[value] ?? value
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
