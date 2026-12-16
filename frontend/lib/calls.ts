import type { Call } from "@/lib/api"

/** 75 → "1:15", 3725 → "1:02:05"; a call that never connected has no length. */
export function formatCallLength(seconds: number): string {
  if (!seconds || seconds < 0) return "–"
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = String(seconds % 60).padStart(2, "0")
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

/** "Incoming · voicemail" */
export function callKind(call: Pick<Call, "direction" | "call_type">): string {
  return `${call.direction === "incoming" ? "Incoming" : "Outgoing"} · ${call.call_type}`
}

/** Whether the call reached a person: everything else (missed, voicemail, abandoned, busy...) did not. */
export function callConnected(call: Pick<Call, "call_type">): boolean {
  return call.call_type === "answered"
}

/** Anything worth opening the row for. */
export function callHasDetail(call: Call): boolean {
  return Boolean(call.notes || call.disposition || call.recording_url || call.voicemail_text || call.summary || call.transcript)
}

export interface TranscriptTurn {
  speaker: string | null     // as JustCall names them: the agent's name, or the caller's number
  caller: boolean            // the speaker label is a phone number, so this is the customer's side
  text: string
}

/**
 * A stored transcript ("Speaker: sentence" a line) as turns, with a speaker's consecutive
 * sentences joined into one. Lines with no speaker are kept as they are.
 */
export function transcriptTurns(transcript: string | null | undefined): TranscriptTurn[] {
  const turns: TranscriptTurn[] = []
  for (const line of (transcript ?? "").split("\n")) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = /^([^:]{1,60}):\s+(.*)$/.exec(trimmed)
    const speaker = match ? match[1].trim() : null
    const text = (match ? match[2] : trimmed).trim()
    if (!text) continue
    const last = turns[turns.length - 1]
    if (last && last.speaker === speaker) {
      last.text += ` ${text}`
    } else {
      turns.push({ speaker, caller: speaker !== null && /^[+\d\s().-]{7,}$/.test(speaker), text })
    }
  }
  return turns
}
