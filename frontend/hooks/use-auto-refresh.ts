"use client"

import { useEffect, useRef, useState, useCallback } from "react"

interface UseAutoRefreshOptions {
  interval?: number // in milliseconds
  enabled?: boolean
  onRefresh: () => void | Promise<void>
}

export function useAutoRefresh({
  interval = 10000, // 10 seconds default
  enabled = true,
  onRefresh,
}: UseAutoRefreshOptions) {
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date())
  const [isRefreshing, setIsRefreshing] = useState(false)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  const refresh = useCallback(async () => {
    if (isRefreshing) return
    setIsRefreshing(true)
    try {
      await onRefresh()
      setLastRefresh(new Date())
    } finally {
      setIsRefreshing(false)
    }
  }, [onRefresh, isRefreshing])

  useEffect(() => {
    if (!enabled) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    intervalRef.current = setInterval(() => {
      refresh()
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
