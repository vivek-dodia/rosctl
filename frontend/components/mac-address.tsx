"use client"

import { useState, useCallback } from "react"
import { api } from "@/lib/api"

// Simple in-memory cache for vendor lookups
const vendorCache = new Map<string, string | null>()

interface MacAddressProps {
  mac: string
  className?: string
}

export function MacAddress({ mac, className = "" }: MacAddressProps) {
  const [vendor, setVendor] = useState<string | null | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [showTooltip, setShowTooltip] = useState(false)

  const lookupVendor = useCallback(async () => {
    if (!mac) return

    // Normalize MAC for cache key
    const cacheKey = mac.toUpperCase().replace(/[:\-\.]/g, "")

    // Check cache first
    if (vendorCache.has(cacheKey)) {
      setVendor(vendorCache.get(cacheKey) ?? null)
      return
    }

    setLoading(true)
    try {
      const result = await api.lookupMacVendor(mac)
      vendorCache.set(cacheKey, result.vendor)
      setVendor(result.vendor)
    } catch {
      vendorCache.set(cacheKey, null)
      setVendor(null)
    } finally {
      setLoading(false)
    }
  }, [mac])

  const handleMouseEnter = () => {
    setShowTooltip(true)
    if (vendor === undefined) {
      lookupVendor()
    }
  }

  const handleMouseLeave = () => {
    setShowTooltip(false)
  }

  return (
    <span
      className={`relative inline-block cursor-default ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <code className="text-xs font-mono">{mac}</code>

      {showTooltip && (
        <span className="absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs rounded bg-popover border border-border shadow-lg whitespace-nowrap">
          {loading ? (
            <span className="text-muted-foreground">Loading...</span>
          ) : vendor ? (
            <span className="text-foreground">{vendor}</span>
          ) : (
            <span className="text-muted-foreground">Unknown vendor</span>
          )}
          {/* Tooltip arrow */}
          <span className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-border" />
        </span>
      )}
    </span>
  )
}
