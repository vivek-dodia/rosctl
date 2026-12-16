"use client"

import { useMemo, useState } from "react"
import { transcriptTurns } from "@/lib/calls"
import { cn } from "@/lib/utils"

const SHOWN = 8   // turns shown before "Show all"

/**
 * A call's transcript as a conversation: who spoke, then what they said. The caller's side is
 * labelled "Caller" (JustCall names it by the phone number); long calls start folded.
 */
export function Transcript({ text, startOpen = false }: { text: string; startOpen?: boolean }) {
  const turns = useMemo(() => transcriptTurns(text), [text])
  const [all, setAll] = useState(startOpen)
  const shown = all ? turns : turns.slice(0, SHOWN)
  return (
    <div className="space-y-1.5">
      {shown.map((turn, i) => (
        <p key={i} className="text-sm flex gap-3">
          <span className={cn("w-20 shrink-0 text-xs pt-0.5 truncate", turn.caller ? "text-foreground font-medium" : "text-muted-foreground")} title={turn.speaker ?? undefined}>
            {turn.caller ? "Caller" : turn.speaker ?? ""}
          </span>
          <span className="min-w-0 break-words">{turn.text}</span>
        </p>
      ))}
      {turns.length > SHOWN && (
        <button onClick={() => setAll(!all)} className="text-xs text-muted-foreground hover:text-foreground hover:underline pl-[5.75rem]">
          {all ? "Show less" : `Show all ${turns.length} turns`}
        </button>
      )}
    </div>
  )
}
