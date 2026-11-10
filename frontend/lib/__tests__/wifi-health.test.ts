import { describe, expect, it } from "vitest"
import type { WifiClient } from "@/lib/api"
import { bandKey, parseUptimeSeconds, signalQuality, summarizeWifiHealth } from "@/lib/wifi-health"

function client(signal: number | null, band: string | null = "5ghz-ax", uptime: string | null = "1m", mac = "02:00:00:00:00:01"): WifiClient {
  return { signal, band, uptime, mac_address: mac } as WifiClient
}

describe("signalQuality", () => {
  it("buckets on the documented thresholds", () => {
    expect(signalQuality(-40)).toBe("excellent")
    expect(signalQuality(-55)).toBe("excellent")
    expect(signalQuality(-56)).toBe("good")
    expect(signalQuality(-67)).toBe("good")
    expect(signalQuality(-68)).toBe("fair")
    expect(signalQuality(-75)).toBe("fair")
    expect(signalQuality(-76)).toBe("weak")
  })

  it("treats missing or non-negative readings as unknown", () => {
    expect(signalQuality(null)).toBeNull()
    expect(signalQuality(undefined)).toBeNull()
    expect(signalQuality(0)).toBeNull()
  })
})

describe("bandKey", () => {
  it("maps RouterOS band names", () => {
    expect(bandKey("2ghz-n")).toBe("2g")
    expect(bandKey("5ghz-ax")).toBe("5g")
    expect(bandKey("6GHz-ax")).toBe("6g")
    expect(bandKey(null)).toBeNull()
    expect(bandKey("unknown")).toBeNull()
  })
})

describe("parseUptimeSeconds", () => {
  it("parses RouterOS durations", () => {
    expect(parseUptimeSeconds("45s")).toBe(45)
    expect(parseUptimeSeconds("3h12m")).toBe(3 * 3600 + 12 * 60)
    expect(parseUptimeSeconds("1w2d3h4m5s")).toBe(604800 + 2 * 86400 + 3 * 3600 + 4 * 60 + 5)
    expect(parseUptimeSeconds("9m59s690ms")).toBe(599)
  })

  it("returns null for anything else", () => {
    expect(parseUptimeSeconds(null)).toBeNull()
    expect(parseUptimeSeconds("")).toBeNull()
    expect(parseUptimeSeconds("00:10:00")).toBeNull()
  })
})

describe("summarizeWifiHealth", () => {
  it("reports an idle AP", () => {
    const h = summarizeWifiHealth([])
    expect(h.verdict).toBe("idle")
    expect(h.avgSignal).toBeNull()
    expect(h.highBandShare).toBeNull()
  })

  it("does not call an AP healthy when no client reports signal", () => {
    const h = summarizeWifiHealth([client(null), client(null)])
    expect(h.verdict).toBe("unknown")
    expect(h.total).toBe(2)
    expect(h.measured).toBe(0)
  })

  it("is good when every client has a usable signal", () => {
    const h = summarizeWifiHealth([client(-50), client(-60), client(-62, "2ghz-n")])
    expect(h.verdict).toBe("good")
    expect(h.counts).toEqual({ excellent: 1, good: 2, fair: 0, weak: 0 })
    expect(h.avgSignal).toBe(-57)
    expect(h.flagged).toEqual([])
  })

  it("is fair with a single weak client and names it", () => {
    const h = summarizeWifiHealth([client(-50), client(-55), client(-60), client(-80)])
    expect(h.verdict).toBe("fair")
    expect(h.summary).toBe("1 of 4 devices has a weak signal")
    expect(h.flagged).toHaveLength(1)
    expect(h.flagged[0].issue).toBe("weak")
  })

  it("is fair when most clients are only fair", () => {
    expect(summarizeWifiHealth([client(-70), client(-72), client(-50)]).verdict).toBe("fair")
  })

  it("is poor when 30% or more are weak", () => {
    const h = summarizeWifiHealth([client(-80), client(-82), client(-78), client(-50), client(-55), client(-60), client(-61), client(-62), client(-63), client(-64)])
    expect(h.verdict).toBe("poor")
    expect(h.summary).toBe("3 of 10 devices have a weak signal")
  })

  it("separates sticky clients from ones passing through, worst first", () => {
    const h = summarizeWifiHealth([
      client(-78, "5ghz-ax", "30s", "02:00:00:00:00:0a"),
      client(-85, "2ghz-n", "2h5m", "02:00:00:00:00:0b"),
      client(-79, "2ghz-n", "10m", "02:00:00:00:00:0c"),
      client(-60, "5ghz-ax", "5d", "02:00:00:00:00:0d"),
    ])
    expect(h.flagged.map((f) => [f.client.mac_address, f.issue])).toEqual([
      ["02:00:00:00:00:0b", "sticky"],
      ["02:00:00:00:00:0c", "sticky"],
      ["02:00:00:00:00:0a", "weak"],
    ])
  })

  it("summarises each band and the share on 5/6 GHz", () => {
    const h = summarizeWifiHealth([
      client(-80, "2ghz-n"), client(-60, "2ghz-n"),
      client(-50, "5ghz-ax"), client(null, "5ghz-ax"),
      client(-58, null),
    ])
    expect(h.bands).toEqual([
      { band: "2g", clients: 2, avgSignal: -70, weak: 1 },
      { band: "5g", clients: 2, avgSignal: -50, weak: 0 },
    ])
    expect(h.highBandShare).toBe(0.5)
    expect(h.measured).toBe(4)
  })
})
