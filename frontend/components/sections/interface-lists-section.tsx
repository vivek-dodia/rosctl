"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, List, Network, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface InterfaceList {
  _index?: string
  name?: string
  include?: string
  exclude?: string
  dynamic?: string
  comment?: string
}

interface InterfaceListMember {
  _index?: string
  list?: string
  interface?: string
  dynamic?: string
  disabled?: string
  comment?: string
}

interface InterfaceListsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "lists" | "members"

export function InterfaceListsSection({ deviceId, refreshKey }: InterfaceListsSectionProps) {
  const [lists, setLists] = useState<InterfaceList[]>([])
  const [members, setMembers] = useState<InterfaceListMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("lists")
  const [searchQuery, setSearchQuery] = useState("")

  // Filter based on search query
  const filteredLists = lists.filter(list => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      list.name?.toLowerCase().includes(query) ||
      list.include?.toLowerCase().includes(query) ||
      list.exclude?.toLowerCase().includes(query) ||
      list.comment?.toLowerCase().includes(query)
    )
  })

  const filteredMembers = members.filter(member => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      member.list?.toLowerCase().includes(query) ||
      member.interface?.toLowerCase().includes(query) ||
      member.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "lists") {
        const result = await api.executeCommand(deviceId, "/interface/list/print")
        if (result.success && result.data) {
          setLists(result.data as InterfaceList[])
        } else {
          setError(result.error || "Failed to fetch interface lists")
        }
      } else {
        const result = await api.executeCommand(deviceId, "/interface/list/member/print")
        if (result.success && result.data) {
          setMembers(result.data as InterfaceListMember[])
        } else {
          setError(result.error || "Failed to fetch list members")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch interface lists")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

  const { isRefreshing } = useAutoRefresh({
    interval: 15000,
    onRefresh: () => fetchData(activeTab, false),
  })

  useEffect(() => {
    fetchData(activeTab, true)
  }, [fetchData, activeTab])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(activeTab, false)
    }
  }, [refreshKey, fetchData, activeTab])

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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          Interface Lists ({activeTab === "lists" ? filteredLists.length : filteredMembers.length}{searchQuery && ` of ${activeTab === "lists" ? lists.length : members.length}`})
        </h2>
        <div className="relative max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search..."
            className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("lists")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "lists" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <List className="h-4 w-4" />
          Lists
        </button>
        <button
          onClick={() => setActiveTab("members")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTab === "members" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Network className="h-4 w-4" />
          Members
        </button>
      </div>

      {activeTab === "lists" ? (
        filteredLists.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <List className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>{searchQuery ? `No lists match "${searchQuery}"` : "No interface lists configured"}</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">Name</th>
                    <th className="p-4 text-left font-medium">Include</th>
                    <th className="p-4 text-left font-medium">Exclude</th>
                    <th className="p-4 text-left font-medium">Type</th>
                    <th className="p-4 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLists.map((list, idx) => (
                    <tr
                      key={`${list.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{list._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <List className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{list.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{list.include || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{list.exclude || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          list.dynamic === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {list.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{list.comment || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        filteredMembers.length === 0 ? (
          <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
            <Network className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>{searchQuery ? `No members match "${searchQuery}"` : "No interface list members"}</p>
          </div>
        ) : (
          <div className="bg-card rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-4 text-left font-medium w-12">#</th>
                    <th className="p-4 text-left font-medium">List</th>
                    <th className="p-4 text-left font-medium">Interface</th>
                    <th className="p-4 text-left font-medium">Type</th>
                    <th className="p-4 text-left font-medium">Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredMembers.map((member, idx) => (
                    <tr
                      key={`${member.list}-${member.interface}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                        member.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{member._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {member.list || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Network className="h-4 w-4 text-foreground" />
                          <span className="text-sm text-foreground">{member.interface || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          member.dynamic === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {member.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{member.comment || "-"}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}
    </div>
  )
}
