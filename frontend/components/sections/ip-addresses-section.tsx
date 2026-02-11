"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Loader2, RefreshCw, Search, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { SectionError } from "@/components/section-error"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface IpAddressData {
  _index?: string
  address?: string
  network?: string
  interface?: string
  dynamic?: string
  disabled?: string
  comment?: string
}

interface IpAddressesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function IpAddressesSection({ deviceId, refreshKey }: IpAddressesSectionProps) {
  const [addresses, setAddresses] = useState<IpAddressData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [filterStatus, setFilterStatus] = useState<string>("all")

  const isDynamic = (addr: IpAddressData) => addr.dynamic === "true"
  const isDisabled = (addr: IpAddressData) => addr.disabled === "true"

  // Filter addresses based on search query and dropdown filters
  const filteredAddresses = useMemo(() => addresses.filter(addr => {
    if (filterType !== "all") {
      if (filterType === "dynamic" && !isDynamic(addr)) return false
      if (filterType === "static" && isDynamic(addr)) return false
    }
    if (filterStatus !== "all") {
      if (filterStatus === "enabled" && isDisabled(addr)) return false
      if (filterStatus === "disabled" && !isDisabled(addr)) return false
    }
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      addr.address?.toLowerCase().includes(query) ||
      addr.network?.toLowerCase().includes(query) ||
      addr.interface?.toLowerCase().includes(query) ||
      addr.comment?.toLowerCase().includes(query)
    )
  }), [addresses, filterType, filterStatus, searchQuery])

  const fetchAddresses = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/ip/address/print detail")
      if (result.success && result.data) {
        setAddresses(result.data as IpAddressData[])
      } else {
        setError(result.error || "Failed to fetch IP addresses")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IP addresses")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAddresses(false),
  })

  useEffect(() => {
    fetchAddresses(true)
  }, [fetchAddresses])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchAddresses(false)
    }
  }, [refreshKey, fetchAddresses])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <SectionError error={error} onRetry={() => fetchAddresses()} />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
          IP Addresses ({filteredAddresses.length}{searchQuery && ` of ${addresses.length}`})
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
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger size="sm" className="w-auto min-w-[100px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="enabled">Enabled</SelectItem>
            <SelectItem value="disabled">Disabled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filteredAddresses.length === 0 && searchQuery ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <p>No addresses match "{searchQuery}"</p>
        </div>
      ) : (
      <div className="bg-card rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">#</th>
              <th className="p-4 text-left font-medium">Address</th>
              <th className="p-4 text-left font-medium">Network</th>
              <th className="p-4 text-left font-medium">Interface</th>
              <th className="p-4 text-left font-medium">Type</th>
              <th className="p-4 text-left font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredAddresses.map((addr, idx) => (
              <tr
                key={`${addr.address}-${idx}`}
                className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                  isDisabled(addr) ? "opacity-50" : ""
                }`}
              >
                <td className="p-4">
                  <span className="text-sm text-muted-foreground">{addr._index || idx}</span>
                </td>
                <td className="p-4">
                  <div className="flex flex-col">
                    <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded inline-block w-fit">
                      {addr.address || "-"}
                    </code>
                    {addr.comment && (
                      <span className="text-xs text-muted-foreground mt-1">{addr.comment}</span>
                    )}
                  </div>
                </td>
                <td className="p-4">
                  <span className="text-sm text-muted-foreground">{addr.network || "-"}</span>
                </td>
                <td className="p-4">
                  <span className="text-sm text-foreground">{addr.interface || "-"}</span>
                </td>
                <td className="p-4">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                      isDynamic(addr)
                        ? "bg-secondary text-muted-foreground"
                        : "bg-secondary text-foreground"
                    }`}
                  >
                    {isDynamic(addr) ? "Dynamic" : "Static"}
                  </span>
                </td>
                <td className="p-4">
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                      isDisabled(addr)
                        ? "bg-destructive/10 text-destructive"
                        : "bg-secondary text-foreground"
                    }`}
                  >
                    {isDisabled(addr) ? "Disabled" : "Enabled"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  )
}
