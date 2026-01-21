"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, User, Shield } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface UserData {
  _index?: string
  name?: string
  group?: string
  address?: string
  last_logged_in?: string
  disabled?: string
  comment?: string
}

interface GroupData {
  _index?: string
  name?: string
  policy?: string
  skin?: string
  comment?: string
}

interface UserManagerSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "users" | "groups"

export function UserManagerSection({ deviceId }: UserManagerSectionProps) {
  const [users, setUsers] = useState<UserData[]>([])
  const [groups, setGroups] = useState<GroupData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("users")

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "users") {
        const result = await api.executeCommand(deviceId, "/user/print")
        if (result.success && result.data) {
          setUsers(result.data as UserData[])
        } else {
          setError(result.error || "Failed to fetch users")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/user/group/print")
        if (result.success && result.data) {
          setGroups(result.data as GroupData[])
        } else {
          setError(result.error || "Failed to fetch groups")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  const isDisabled = (item: UserData) => item.disabled === "true"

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
        <Button variant="outline" size="sm" onClick={() => fetchData()}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">User Manager</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("users")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "users" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Users ({users.length})
        </button>
        <button
          onClick={() => setActiveTab("groups")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "groups" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Groups ({groups.length})
        </button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === "users" ? (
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
                          className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                            user.group === "full"
                              ? "bg-destructive/10 text-destructive"
                              : user.group === "write"
                              ? "bg-secondary text-muted-foreground"
                              : "bg-foreground/10 text-foreground"
                          }`}
                        >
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
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Policy</th>
                  <th className="p-4 text-left font-medium">Skin</th>
                </tr>
              </thead>
              <tbody>
                {groups.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-muted-foreground">
                      No groups found
                    </td>
                  </tr>
                ) : (
                  groups.map((group, idx) => (
                    <tr
                      key={`${group.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{group._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Shield className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{group.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground max-w-md truncate block">
                          {group.policy || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{group.skin || "default"}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
