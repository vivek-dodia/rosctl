"use client"

import { createContext, useContext, useState, useEffect, ReactNode } from "react"

interface SidebarContextType {
  collapsed: boolean
  setCollapsed: (collapsed: boolean) => void
  toggle: () => void
}

const SidebarContext = createContext<SidebarContextType>({
  collapsed: false,
  setCollapsed: () => {},
  toggle: () => {},
})

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false)
  const [mounted, setMounted] = useState(false)

  // Load from localStorage after mount
  useEffect(() => {
    setMounted(true)
    try {
      const stored = localStorage.getItem("sidebar-collapsed")
      if (stored === "true") {
        setCollapsed(true)
      }
    } catch (e) {
      // localStorage not available
    }
  }, [])

  const handleSetCollapsed = (value: boolean) => {
    setCollapsed(value)
    try {
      localStorage.setItem("sidebar-collapsed", String(value))
    } catch (e) {
      // localStorage not available
    }
  }

  const toggle = () => {
    handleSetCollapsed(!collapsed)
  }

  return (
    <SidebarContext.Provider value={{ collapsed, setCollapsed: handleSetCollapsed, toggle }}>
      {children}
    </SidebarContext.Provider>
  )
}

export function useSidebar() {
  return useContext(SidebarContext)
}
