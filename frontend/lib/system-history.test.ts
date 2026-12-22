import { describe, expect, it } from "vitest"
import { changeMatches, historyChanges, parseTrace, tidyCommand } from "./system-history"

describe("parseTrace", () => {
  it("reads how and from where a change came", () => {
    expect(parseTrace("tcp-msg(winbox):admin@172.27.29.94")).toEqual({ via: "winbox", from: "172.27.29.94" })
    expect(parseTrace("ssh:admin@10.0.0.5")).toEqual({ via: "ssh", from: "10.0.0.5" })
  })
  it("keeps what it cannot read, and takes nothing from nothing", () => {
    expect(parseTrace("scheduler")).toEqual({ via: "scheduler", from: null })
    expect(parseTrace(undefined)).toEqual({ via: null, from: null })
  })
})

describe("historyChanges", () => {
  const rows = [
    { ".id": "*1", action: "address removed", by: "admin", policy: "write", time: "2026-12-08 16:12:56", redo: "/ip address remove *375", undo: "/ip address add address=192.0.2.1/24", trace: "tcp-msg(winbox):admin@198.51.100.7" },
    { ".id": "*2", action: "nat rule removed", by: "admin", time: "2026-12-22 14:07:34", redo: "/ip firewall nat remove *10", undo: "", undoable: "false" },
    { action: "something old", time: "" },
  ]
  it("orders newest first, undated rows last", () => {
    expect(historyChanges(rows).map((c) => c.action)).toEqual(["nat rule removed", "address removed", "something old"])
  })
  it("carries the commands, the source and whether it can be undone", () => {
    const [nat, address, old] = historyChanges(rows)
    expect(address).toMatchObject({ key: "*1", by: "admin", via: "winbox", from: "198.51.100.7", redo: "/ip address remove *375", undoable: true })
    expect(nat).toMatchObject({ undo: null, undoable: false })
    expect(old).toMatchObject({ at: null, by: null, redo: null, undoable: false })
  })
  it("is searched across action, user, source and commands", () => {
    const [nat, address] = historyChanges(rows)
    expect(changeMatches(address, "winbox 192.0.2")).toBe(true)
    expect(changeMatches(address, "nat")).toBe(false)
    expect(changeMatches(nat, "")).toBe(true)
  })
})

describe("tidyCommand", () => {
  it("joins RouterOS's wrapped lines", () => {
    expect(tidyCommand("/ip dhcp-server add add-arp=yes \\\n          name=BringUp")).toBe("/ip dhcp-server add add-arp=yes name=BringUp")
  })
})
