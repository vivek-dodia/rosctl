"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, List, Clock, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface AddressListEntry {
  _index?: string
  list?: string
  address?: string
  creation_time?: string
  timeout?: string
  dynamic?: string
  disabled?: string
  comment?: string
}

interface FirewallAddressListsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function FirewallAddressListsSection({ deviceId, refreshKey }: FirewallAddressListsSectionProps) {
  const [entries, setEntries] = useState<AddressListEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedList, setSelectedList] = useState<string>("all")
  const [searchQuery, setSearchQuery] = useState("")

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/firewall/address-list/print")
      if (result.success && result.data) {
        setEntries(result.data as AddressListEntry[])
      } else {
        setError(result.error || "Failed to fetch address lists")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch address lists")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(false)
    }
  }, [refreshKey, fetchData])

  const lists: string[] = ["all", ...Array.from(new Set(entries.map(e => e.list).filter((v): v is string => Boolean(v)))).sort()]
  const filteredEntries = entries.filter(entry => {
    const listMatch = selectedList === "all" || entry.list === selectedList
    if (!listMatch) return false
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      entry.list?.toLowerCase().includes(query) ||
      entry.address?.toLowerCase().includes(query) ||
      entry.comment?.toLowerCase().includes(query)
    )
  })

  const isDisabled = (entry: AddressListEntry) => entry.disabled === "true"
  const isDynamic = (entry: AddressListEntry) => entry.dynamic === "true"

  // Group entries by list for summary
  const listCounts = entries.reduce((acc, entry) => {
    const list = entry.list || "unknown"
    acc[list] = (acc[list] || 0) + 1
    return acc
  }, {} as Record<string, number>)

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
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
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
          Address Lists ({filteredEntries.length}{searchQuery && ` of ${entries.filter(e => selectedList === "all" || e.list === selectedList).length}`} entries)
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

      {/* List Summary Cards */}
      {Object.keys(listCounts).length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2">
          {Object.entries(listCounts).slice(0, 12).map(([list, count]) => (
            <button
              key={list}
              onClick={() => setSelectedList(list)}
              className={`bg-card rounded-lg p-3 text-left hover:bg-secondary transition-colors ${
                selectedList === list ? "ring-1 ring-foreground/20" : ""
              }`}
            >
              <div className="text-lg font-bold text-foreground">{count}</div>
              <div className="text-xs text-muted-foreground truncate">{list}</div>
            </button>
          ))}
        </div>
      )}

      {lists.length > 1 && (
        <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit flex-wrap max-w-full overflow-x-auto">
          {lists.slice(0, 15).map(list => (
            <button
              key={list}
              onClick={() => setSelectedList(list)}
              className={`px-3 py-1.5 text-sm rounded-lg transition-colors whitespace-nowrap ${
                selectedList === list ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {list === "all" ? "All Lists" : list}
            </button>
          ))}
          {lists.length > 15 && (
            <span className="px-3 py-1.5 text-sm text-muted-foreground">+{lists.length - 15} more</span>
          )}
        </div>
      )}

      {filteredEntries.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <List className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No entries match "${searchQuery}"` : "No address list entries"}</p>
          {!searchQuery && <p className="text-sm mt-2">Address lists are used to group IPs for firewall rules</p>}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">List</th>
                  <th className="p-4 text-left font-medium">Address</th>
                  <th className="p-4 text-left font-medium">Timeout</th>
                  <th className="p-4 text-left font-medium">Type</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((entry, idx) => (
                  <tr
                    key={`${entry.list}-${entry.address}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(entry) ? "opacity-50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        {entry.list || "-"}
                      </span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground">{entry.address || "-"}</code>
                    </td>
                    <td className="p-4">
                      {entry.timeout ? (
                        <div className="flex items-center gap-1 text-sm text-yellow-400">
                          <Clock className="h-3 w-3" />
                          {entry.timeout}
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">permanent</span>
                      )}
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        isDynamic(entry)
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {isDynamic(entry) ? "Dynamic" : "Static"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground truncate max-w-48 block">
                        {entry.comment || "-"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
