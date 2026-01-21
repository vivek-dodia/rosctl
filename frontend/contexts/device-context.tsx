"use client"

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react"
import { api, Device } from "@/lib/api"

interface DeviceContextValue {
  device: Device | null
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
}

const DeviceContext = createContext<DeviceContextValue | undefined>(undefined)

interface DeviceProviderProps {
  deviceId: number
  children: ReactNode
}

export function DeviceProvider({ deviceId, children }: DeviceProviderProps) {
  const [device, setDevice] = useState<Device | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchDevice = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await api.getDevice(deviceId)
      setDevice(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch device")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  useEffect(() => {
    fetchDevice()
  }, [fetchDevice])

  const refetch = useCallback(async () => {
    await fetchDevice()
  }, [fetchDevice])

  return (
    <DeviceContext.Provider value={{ device, loading, error, refetch }}>
      {children}
    </DeviceContext.Provider>
  )
}

export function useDevice() {
  const context = useContext(DeviceContext)
  if (context === undefined) {
    throw new Error("useDevice must be used within a DeviceProvider")
  }
  return context
}
