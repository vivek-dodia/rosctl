"use client"

import { useEffect, useRef, useState, useCallback } from "react"

interface UseAutoRefreshOptions {
  interval?: number // in milliseconds
  enabled?: boolean
  onRefresh: (forceRefresh?: boolean) => void | Promise<void>
}

/**
 * Periodic refresh that pauses while the tab is hidden and refreshes once when it
 * becomes visible again, so ~100 device sections do not keep polling in background tabs.
 */
export function useAutoRefresh({
  interval = 10000, // 10 seconds default
  enabled = true,
  onRefresh,
}: UseAutoRefreshOptions) {
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())
  const [isRefreshing, setIsRefreshing] = useState(false)
  const isRefreshingRef = useRef(false)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  const refresh = useCallback(async (forceRefresh = false) => {
    if (isRefreshingRef.current) return
    isRefreshingRef.current = true
    setIsRefreshing(true)
    try {
      await onRefresh(forceRefresh)
      setLastRefresh(new Date())
    } finally {
      isRefreshingRef.current = false
      setIsRefreshing(false)
    }
  }, [onRefresh])

  useEffect(() => {
    const stop = () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
    const start = () => {
      if (!intervalRef.current) {
        intervalRef.current = setInterval(() => {
          refresh(false) // Auto-refresh uses cache
        }, interval)
      }
    }

    if (!enabled) {
      stop()
      return
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stop()
      } else {
        refresh(false) // catch up immediately on return
        start()
      }
    }

    if (!document.hidden) start()
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      stop()
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [enabled, interval, refresh])

  return {
    lastRefresh,
    isRefreshing,
    refresh,
  }
}
