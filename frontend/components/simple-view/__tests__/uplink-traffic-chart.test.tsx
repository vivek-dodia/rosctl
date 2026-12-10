import { describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import type { UplinkTrafficResponse } from "@/lib/api"
import { UplinkTrafficChartView } from "@/components/simple-view/uplink-traffic-chart"
import { trafficCeiling, trafficSubtitle } from "@/lib/uplink-traffic"

const history = (extra: Partial<UplinkTrafficResponse> = {}): UplinkTrafficResponse => ({
  range: "24h", bucket_seconds: 300, since: "2026-11-09T12:00:00Z", first_sample_at: "2026-11-01T00:00:00Z",
  interface: "sfp-sfpplus1",
  points: [
    { t: "2026-11-10T11:50:00Z", rx_bps: 420_000_000, tx_bps: 38_000_000, rx_peak_bps: 420_000_000, tx_peak_bps: 38_000_000 },
    { t: "2026-11-10T11:55:00Z", rx_bps: 610_000_000, tx_bps: 52_000_000, rx_peak_bps: 610_000_000, tx_peak_bps: 52_000_000 },
  ],
  rx_bytes: 1_200_000_000_000, tx_bytes: 310_000_000_000, rx_peak_bps: 2_100_000_000, tx_peak_bps: 400_000_000,
  ...extra,
})

const render = (data: UplinkTrafficResponse | null, extra: { loading?: boolean; error?: string | null } = {}) =>
  renderToStaticMarkup(
    <UplinkTrafficChartView title="WAN traffic" range="24h" onRange={() => {}} data={data} loading={extra.loading ?? false} error={extra.error ?? null} />,
  )

describe("uplink traffic", () => {
  it("summarises the range under the title", () => {
    const text = trafficSubtitle(history())
    expect(text).toContain("sfp-sfpplus1")
    expect(text).toContain("down,")
    expect(text).toContain("peak 2.10 Gbps down")
    expect(trafficSubtitle(null)).toBe("No history yet")
    expect(trafficSubtitle(history({ first_sample_at: null, interface: null, points: [] }))).toBe("No history yet")
    expect(trafficSubtitle(history({ points: [] }))).toBe("sfp-sfpplus1")
  })

  it("keeps headroom above the busiest point and never a flat axis", () => {
    expect(trafficCeiling(history().points)).toBe(701_500_000)
    expect(trafficCeiling([{ rx_bps: 0, tx_bps: 0 }])).toBe(1_000_000)
    expect(trafficCeiling([])).toBe(1_000_000)
  })

  it("renders the title, ranges and legend", () => {
    const html = render(history())
    expect(html).toContain("WAN traffic")
    expect(html).toContain("7 days")
    expect(html).toContain("30 days")
    expect(html).toContain("Down")
    expect(html).not.toContain("No traffic")
  })

  it("explains an empty chart", () => {
    expect(render(history({ first_sample_at: null, interface: null, points: [] }))).toContain("No traffic history yet.")
    expect(render(history({ points: [] }))).toContain("No traffic samples in this range yet.")
    expect(render(null, { error: "Failed to fetch" })).toContain("Failed to fetch")
  })
})
