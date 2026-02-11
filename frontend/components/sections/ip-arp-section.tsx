"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Loader2, RefreshCw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"
import { SectionError } from "@/components/section-error"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface ArpData {
  _index?: string
  address?: string
  mac_address?: string
  interface?: string
  published?: string
  invalid?: string
  DHCP?: string
  dynamic?: string
  complete?: string
  disabled?: string
  comment?: string
}

interface IpArpSectionProps {
  deviceId: number
  refreshKey?: number
}

export function IpArpSection({ deviceId, refreshKey }: IpArpSectionProps) {
  const [entries, setEntries] = useState<ArpData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [filterStatus, setFilterStatus] = useState<string>("all")

  const isDynamic = (entry: ArpData) => entry.dynamic === "true"
  const isComplete = (entry: ArpData) => entry.complete === "true"
  const isDHCP = (entry: ArpData) => entry.DHCP === "true"

  // Filter entries based on search query and dropdown filters
  const filteredEntries = useMemo(() => entries.filter(entry => {
    if (filterType !== "all") {
      if (filterType === "dynamic" && !isDynamic(entry)) return false
      if (filterType === "static" && isDynamic(entry)) return false
      if (filterType === "dhcp" && !isDHCP(entry)) return false
    }
    if (filterStatus !== "all") {
      if (filterStatus === "complete" && !isComplete(entry)) return false
      if (filterStatus === "incomplete" && isComplete(entry)) return false
    }
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      entry.address?.toLowerCase().includes(query) ||
      entry.mac_address?.toLowerCase().includes(query) ||
      entry.interface?.toLowerCase().includes(query) ||
      entry.comment?.toLowerCase().includes(query)
    )
  }), [entries, filterType, filterStatus, searchQuery])

  const fetchArp = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/arp/print detail")
      if (result.success && result.data) {
        setEntries(result.data as ArpData[])
      } else {
        setError(result.error || "Failed to fetch ARP entries")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch ARP entries")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchArp(false),
  })

  useEffect(() => {
    fetchArp(true)
  }, [fetchArp])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchArp(false)
    }
  }, [refreshKey, fetchArp])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <SectionError error={error} onRetry={() => fetchArp()} />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          ARP Table ({filteredEntries.length}{searchQuery && ` of ${entries.length}`})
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
        <Select value={filterType} onValueChange={setFilterType}>
          <SelectTrigger size="sm" className="w-auto min-w-[100px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="dynamic">Dynamic</SelectItem>
            <SelectItem value="static">Static</SelectItem>
            <SelectItem value="dhcp">DHCP</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger size="sm" className="w-auto min-w-[100px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="complete">Complete</SelectItem>
            <SelectItem value="incomplete">Incomplete</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">IP Address</th>
                <th className="p-4 text-left font-medium">MAC Address</th>
                <th className="p-4 text-left font-medium">Interface</th>
                <th className="p-4 text-left font-medium">Type</th>
                <th className="p-4 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-muted-foreground">
                    {searchQuery ? `No entries match "${searchQuery}"` : "No ARP entries found"}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry, idx) => (
                  <tr
                    key={`${entry.address}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded">
                        {entry.address || "-"}
                      </code>
                    </td>
                    <td className="p-4">
                      {entry.mac_address ? (
                        <MacAddress mac={entry.mac_address} className="text-muted-foreground" />
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-foreground">{entry.interface || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-1">
                        {isDynamic(entry) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            Dynamic
                          </span>
                        )}
                        {!isDynamic(entry) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            Static
                          </span>
                        )}
                        {isDHCP(entry) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            DHCP
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isComplete(entry)
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {isComplete(entry) ? "Complete" : "Incomplete"}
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
