"use client"

import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from "react"
import { api } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"

interface SettingsContextType {
  visibleMenus: string[]
  isMenuVisible: (menuId: string) => boolean
  refreshSettings: () => Promise<void>
  isLoading: boolean
}

const SettingsContext = createContext<SettingsContextType | undefined>(undefined)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [visibleMenus, setVisibleMenus] = useState<string[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const { isAuthenticated } = useAuth()

  const refreshSettings = useCallback(async () => {
    if (!isAuthenticated) {
      setVisibleMenus([])
      setIsLoading(false)
      return
    }

    try {
      setIsLoading(true)
      const settings = await api.getSettings()
      setVisibleMenus(settings.visible_menus || [])
    } catch (err) {
      console.error("Failed to fetch settings for menu visibility:", err)
      setVisibleMenus([])
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated])

  useEffect(() => {
    refreshSettings()
  }, [refreshSettings])

  // Empty array means all menus are visible (default/backward compatible)
  const isMenuVisible = useCallback((menuId: string): boolean => {
    if (visibleMenus.length === 0) {
      return true // All visible when array is empty
    }
    return visibleMenus.includes(menuId)
  }, [visibleMenus])

  return (
    <SettingsContext.Provider value={{
      visibleMenus,
      isMenuVisible,
      refreshSettings,
      isLoading,
    }}>
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const context = useContext(SettingsContext)
  if (context === undefined) {
    throw new Error("useSettings must be used within a SettingsProvider")
  }
  return context
}
