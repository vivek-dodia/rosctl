import { describe, expect, it } from "vitest"
import type { Call } from "@/lib/api"
import { callConnected, callHasDetail, callKind, formatCallLength, transcriptTurns } from "./calls"

describe("formatCallLength", () => {
  it("formats minutes and hours", () => {
    expect(formatCallLength(5)).toBe("0:05")
    expect(formatCallLength(75)).toBe("1:15")
    expect(formatCallLength(3725)).toBe("1:02:05")
  })
  it("shows a dash for a call with no length", () => {
    expect(formatCallLength(0)).toBe("–")
    expect(formatCallLength(-3)).toBe("–")
  })
})

describe("call descriptions", () => {
  it("names direction and outcome", () => {
    expect(callKind({ direction: "incoming", call_type: "voicemail" })).toBe("Incoming · voicemail")
    expect(callKind({ direction: "outgoing", call_type: "answered" })).toBe("Outgoing · answered")
  })
  it("only an answered call connected", () => {
    expect(callConnected({ call_type: "answered" })).toBe(true)
    expect(callConnected({ call_type: "abandoned" })).toBe(false)
  })
  it("knows when a row has something to open", () => {
    const empty = { notes: null, disposition: null, recording_url: null, voicemail_text: null, summary: null, transcript: null } as Call
    expect(callHasDetail(empty)).toBe(false)
    expect(callHasDetail({ ...empty, notes: "reset the router" })).toBe(true)
  })
})

describe("transcriptTurns", () => {
  it("joins a speaker's consecutive lines and marks the caller's side", () => {
    const turns = transcriptTurns("+ 15550100: hello\nAgent One: hi\nAgent One: how can I help\n15550100: my internet is down: again\n\nno speaker here")
    expect(turns).toEqual([
      { speaker: "+ 15550100", caller: true, text: "hello" },
      { speaker: "Agent One", caller: false, text: "hi how can I help" },
      { speaker: "15550100", caller: true, text: "my internet is down: again" },
      { speaker: null, caller: false, text: "no speaker here" },
    ])
  })

  it("is empty for no transcript", () => {
    expect(transcriptTurns(null)).toEqual([])
    expect(transcriptTurns("  \n")).toEqual([])
  })
})
