"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, User, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SystemUserData {
  _index?: string
  name?: string
  group?: string
  address?: string
  last_logged_in?: string
  disabled?: string
  comment?: string
}

interface SystemUsersSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemUsersSection({ deviceId }: SystemUsersSectionProps) {
  const [users, setUsers] = useState<SystemUserData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchUsers = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/user/print")
      if (result.success && result.data) {
        setUsers(result.data as SystemUserData[])
      } else {
        setError(result.error || "Failed to fetch users")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch users")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchUsers(false),
  })

  useEffect(() => {
    fetchUsers(true)
  }, [fetchUsers])

  const isDisabled = (user: SystemUserData) => user.disabled === "true"

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchUsers()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Users ({users.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchUsers(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Username</th>
                <th className="p-4 text-left font-medium">Group</th>
                <th className="p-4 text-left font-medium">Allowed Address</th>
                <th className="p-4 text-left font-medium">Last Login</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    No users found
                  </td>
                </tr>
              ) : (
                users.map((user, idx) => (
                  <tr
                    key={`${user.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(user) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{user._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <User className="h-4 w-4 text-foreground" />
                        <span className="text-sm font-medium text-foreground">{user.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium ${
                          user.group === "full"
                            ? "bg-destructive/10 text-destructive"
                            : user.group === "write"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-foreground/10 text-foreground"
                        }`}
                      >
                        <Shield className="h-3 w-3" />
                        {user.group || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{user.address || "any"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{user.last_logged_in || "never"}</span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(user)
                            ? "bg-destructive/10 text-destructive"
                            : "bg-secondary text-foreground"
                        }`}
                      >
                        {isDisabled(user) ? "Disabled" : "Enabled"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
