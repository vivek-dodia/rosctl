import { describe, expect, it } from "vitest"
import { priorityClass, priorityLabel, ticketTitleFromCall } from "./tickets"

const call = (notes: string | null, extra = {}) => ({ notes, voicemail_text: null, call_type: "answered", direction: "incoming" as const, ...extra })

describe("ticketTitleFromCall", () => {
  it("drops the old ticket number and the account in front of the note", () => {
    expect(ticketTitleFromCall(call("#4512 HarborUnit12 - no internet since Monday"))).toBe("no internet since Monday")
    expect(ticketTitleFromCall(call("Issue : - HarborUnit12 - router offline"))).toBe("router offline")
  })

  it("skips link lines and empty lines", () => {
    expect(ticketTitleFromCall(call("TicketLink: https://crm.example.com/tickets/1\n\nSlow speeds in the evening"))).toBe("Slow speeds in the evening")
  })

  it("shortens a very long line", () => {
    const title = ticketTitleFromCall(call("x".repeat(300)))
    expect(title.length).toBe(120)
    expect(title.endsWith("...")).toBe(true)
  })

  it("falls back to what kind of call it was", () => {
    expect(ticketTitleFromCall(call(null, { call_type: "voicemail" }))).toBe("Voicemail to return")
    expect(ticketTitleFromCall(call("", { call_type: "missed" }))).toBe("Missed call to return")
    expect(ticketTitleFromCall(call(null, { direction: "outgoing" }))).toBe("Follow up on call")
  })
})

describe("priority", () => {
  it("labels and colours", () => {
    expect([1, 2, 3, 4, 9].map(priorityLabel)).toEqual(["Low", "Normal", "High", "Urgent", "Normal"])
    expect(priorityClass(4)).toContain("red")
    expect(priorityClass(2)).toContain("muted")
  })
})
