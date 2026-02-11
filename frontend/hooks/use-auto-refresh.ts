"use client"

import { useEffect, useRef, useState, useCallback } from "react"

interface UseAutoRefreshOptions {
  interval?: number // in milliseconds
  enabled?: boolean
  onRefresh: (forceRefresh?: boolean) => void | Promise<void>
}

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
    if (!enabled) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    intervalRef.current = setInterval(() => {
      refresh(false) // Auto-refresh uses cache
    }, interval)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [enabled, interval, refresh])

  return {
    lastRefresh,
    isRefreshing,
    refresh,
  }
}
