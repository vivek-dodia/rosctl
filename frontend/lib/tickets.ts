import type { Call } from "@/lib/api"

export const PRIORITIES = [
  { value: 1, label: "Low" },
  { value: 2, label: "Normal" },
  { value: 3, label: "High" },
  { value: 4, label: "Urgent" },
] as const

export function priorityLabel(priority: number): string {
  return PRIORITIES.find((p) => p.value === priority)?.label ?? "Normal"
}

/** Text colour for a priority; normal and low stay quiet. */
export function priorityClass(priority: number): string {
  return priority >= 4 ? "text-red-500 font-medium" : priority === 3 ? "text-amber-500 font-medium" : "text-muted-foreground"
}

/**
 * A starting title for a ticket opened from a call: the first line of the agent's note that says
 * something, without the old ticket number, link lines or the account name in front.
 */
export function ticketTitleFromCall(call: Pick<Call, "notes" | "voicemail_text" | "call_type" | "direction">): string {
  for (const raw of (call.notes ?? "").split("\n")) {
    if (/https?:\/\//i.test(raw) || /^\s*ticket\s*link/i.test(raw)) continue
    let line = raw.replace(/^\s*#\d+\s*/, "").replace(/^\s*issue\s*:\s*-?\s*/i, "").trim()
    line = line.replace(/^[A-Za-z0-9]*unit[a-z0-9]{1,10}\s*[-:–]\s*/i, "").trim()
    if (line.length >= 4) return line.length > 120 ? `${line.slice(0, 117).trimEnd()}...` : line
  }
  if (call.call_type === "voicemail") return "Voicemail to return"
  return call.direction === "incoming" && call.call_type !== "answered" ? "Missed call to return" : "Follow up on call"
}
