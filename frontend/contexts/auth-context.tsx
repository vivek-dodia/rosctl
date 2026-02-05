"use client"

import { createContext, useContext, useEffect, useState, ReactNode } from "react"
import { useRouter, usePathname } from "next/navigation"
import { api, CurrentUser, onAuthError } from "@/lib/api"
import { toast } from "@/hooks/use-toast"

interface AuthContextType {
  isAuthenticated: boolean
  isLoading: boolean
  user: CurrentUser | null
  canManageUsers: boolean
  canManageDevices: boolean
  canWrite: (action: string) => boolean
  effectiveActions: string[] | null
  login: (username: string, password: string) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [user, setUser] = useState<CurrentUser | null>(null)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const router = useRouter()
  const pathname = usePathname()

  const loadUserFromStorage = () => {
    if (typeof window !== "undefined") {
      const storedUser = localStorage.getItem("rosctl_user")
      if (storedUser) {
        try {
          return JSON.parse(storedUser) as CurrentUser
        } catch {
          return null
        }
      }
    }
    return null
  }

  const saveUserToStorage = (user: CurrentUser | null) => {
    if (typeof window !== "undefined") {
      if (user) {
        localStorage.setItem("rosctl_user", JSON.stringify(user))
      } else {
        localStorage.removeItem("rosctl_user")
      }
    }
  }

  useEffect(() => {
    // Check for existing token and user on mount
    const token = api.getToken()
    if (token) {
      const storedUser = loadUserFromStorage()
      if (storedUser) {
        setUser(storedUser)
        setIsAuthenticated(true)
      } else {
        // Token exists but no user - try to fetch user info
        api.getCurrentUser()
          .then((currentUser) => {
            setUser(currentUser)
            saveUserToStorage(currentUser)
            setIsAuthenticated(true)
          })
          .catch(() => {
            // Token is invalid
            api.logout()
            setIsAuthenticated(false)
          })
      }
    }
    setIsLoading(false)
  }, [])

  // Listen for auth errors (401 responses) from any API call
  useEffect(() => {
    const unsubscribe = onAuthError(() => {
      // Token expired or invalid - redirect to login
      setUser(null)
      saveUserToStorage(null)
      setIsAuthenticated(false)
      toast({
        title: "Session Expired",
        description: "Your session has expired. Please log in again.",
        variant: "destructive",
      })
      router.push("/login")
    })

    return unsubscribe
  }, [router])

  useEffect(() => {
    // Reset logging out flag when we reach the landing page
    if (isLoggingOut && pathname === "/") {
      setIsLoggingOut(false)
    }
  }, [isLoggingOut, pathname])

  useEffect(() => {
    // Redirect logic
    // Allow landing page (/), login page, and docs without auth
    const publicPaths = ["/", "/login"]
    const publicPrefixes = ["/docs"]
    if (!isLoading && !isLoggingOut) {
      const isPublicPath = publicPaths.includes(pathname) || publicPrefixes.some(prefix => pathname.startsWith(prefix))
      if (!isAuthenticated && !isPublicPath) {
        router.push("/login")
      } else if (isAuthenticated && pathname === "/login") {
        router.push("/dashboard")
      }
    }
  }, [isAuthenticated, isLoading, isLoggingOut, pathname, router])

  const login = async (username: string, password: string) => {
    await api.login(username, password)
    // Fetch full user info (with permission flags) from /me endpoint
    const currentUser = await api.getCurrentUser()
    setUser(currentUser)
    saveUserToStorage(currentUser)
    setIsAuthenticated(true)
    router.push("/dashboard")
  }

  const logout = () => {
    setIsLoggingOut(true)
    api.logout()
    setUser(null)
    saveUserToStorage(null)
    setIsAuthenticated(false)
    router.push("/")
  }

  const refreshUser = async () => {
    try {
      const currentUser = await api.getCurrentUser()
      setUser(currentUser)
      saveUserToStorage(currentUser)
    } catch {
      // Failed to refresh - token may be invalid
      logout()
    }
  }

  const canManageUsers = user?.role === "superuser"
  const canManageDevices = user?.role === "superuser" || user?.role === "admin"

  // Get effective actions from user (null means all actions allowed)
  const effectiveActions = user?.effective_actions ?? null

  // Check if user can perform a specific write action
  const canWrite = (action: string): boolean => {
    if (!user) return false

    // Superuser bypasses all permission checks
    if (user.role === "superuser") return true

    // If user has effective_actions = null, they have all permissions (admin default)
    if (effectiveActions === null) return true

    // Check if action is in the user's effective actions list
    return effectiveActions.includes(action)
  }

  return (
    <AuthContext.Provider value={{
      isAuthenticated,
      isLoading,
      user,
      canManageUsers,
      canManageDevices,
      canWrite,
      effectiveActions,
      login,
      logout,
      refreshUser
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}
