import { describe, expect, it } from "vitest"
import { formatWatts } from "@/lib/poe"

describe("formatWatts", () => {
  it("shows watts with a decimal only when small", () => {
    expect(formatWatts(0)).toBe("0 W")
    expect(formatWatts(6.44)).toBe("6.4 W")
    expect(formatWatts(99.96)).toBe("100 W")
    expect(formatWatts(412.6)).toBe("413 W")
  })
  it("switches to kilowatts", () => {
    expect(formatWatts(1000)).toBe("1.00 kW")
    expect(formatWatts(2345)).toBe("2.35 kW")
    expect(formatWatts(12345)).toBe("12.3 kW")
  })
  it("shows a dash without a reading", () => {
    expect(formatWatts(null)).toBe("–")
    expect(formatWatts(undefined)).toBe("–")
  })
})
