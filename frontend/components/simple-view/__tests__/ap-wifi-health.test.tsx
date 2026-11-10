import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { WifiClient } from "@/lib/api"
import { ApWifiHealth } from "@/components/simple-view/ap-wifi-health"

function client(signal: number | null, extra: Partial<WifiClient> = {}): WifiClient {
  return { signal, band: "5ghz-ax", uptime: "1m", mac_address: "02:00:00:00:00:01", ...extra } as WifiClient
}

const render = (clients: WifiClient[]) => renderToStaticMarkup(<ApWifiHealth clients={clients} />)

describe("ApWifiHealth", () => {
  it("renders an idle AP without a distribution", () => {
    const html = render([])
    expect(html).toContain("Idle")
    expect(html).toContain("Signal quality appears here once devices connect.")
    expect(html).not.toContain("Needs attention")
  })

  it("says so when clients report no signal", () => {
    expect(render([client(null)])).toContain("not reporting signal strength")
  })

  it("renders the distribution, bands and flagged clients", () => {
    const html = render([
      client(-50),
      client(-60, { band: "2ghz-n" }),
      client(-82, { uptime: "2h", hostname: "living-room-tv", mac_address: "02:00:00:00:00:02" }),
      client(-79, { uptime: "20s", mac_address: "02:00:00:00:00:03" }),
    ])
    expect(html).toContain("Poor")
    expect(html).toContain("2 of 4 devices have a weak signal")
    expect(html).toContain("2.4 GHz")
    expect(html).toContain("Needs attention")
    expect(html).toContain("living-room-tv")
    expect(html).toContain("Stuck")
    expect(html.indexOf("living-room-tv")).toBeLessThan(html.indexOf("-79 dBm"))
  })

  it("collapses a long list of weak clients", () => {
    const many = Array.from({ length: 9 }, (_, i) => client(-80 - i, { mac_address: `02:00:00:00:00:1${i}` }))
    expect(render(many)).toContain("and 3 more with a weak signal")
  })
})
