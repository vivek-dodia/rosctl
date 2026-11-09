import { describe, expect, it, vi } from "vitest"
import { apiCache } from "@/lib/api-cache"

describe("apiCache", () => {
  it("tiers TTL by command volatility", () => {
    expect(apiCache.getTTL("/system/resource/print")).toBe(0)       // dynamic: never cached
    expect(apiCache.getTTL("/interface/print")).toBeGreaterThan(0)  // structural or static
    expect(apiCache.getTTL("/some/unknown/thing")).toBe(0)          // unknown: no cache
  })

  it("dedupes concurrent requests for the same key", async () => {
    apiCache.clear()
    const fetcher = vi.fn(() => new Promise<number>((resolve) => setTimeout(() => resolve(42), 10)))
    const key = "cmd:1:/ip/address/print"
    const [a, b] = await Promise.all([apiCache.get(key, fetcher), apiCache.get(key, fetcher)])
    expect(a).toBe(42)
    expect(b).toBe(42)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("serves cached structural data until invalidated for that device", async () => {
    apiCache.clear()
    const key = "cmd:7:/interface/print"
    const fetcher = vi.fn(async () => ({ n: Math.random() }))
    const first = await apiCache.get(key, fetcher)
    const second = await apiCache.get(key, fetcher)
    expect(second).toBe(first)
    expect(fetcher).toHaveBeenCalledTimes(1)

    apiCache.invalidateDevice(8) // another device: no effect
    expect(await apiCache.get(key, fetcher)).toBe(first)

    apiCache.invalidateDevice(7)
    const third = await apiCache.get(key, fetcher)
    expect(third).not.toBe(first)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })

  it("bypasses the cache when asked", async () => {
    apiCache.clear()
    const key = "cmd:9:/interface/print"
    const fetcher = vi.fn(async () => Date.now())
    await apiCache.get(key, fetcher)
    await apiCache.get(key, fetcher, true)
    expect(fetcher).toHaveBeenCalledTimes(2)
  })
})
