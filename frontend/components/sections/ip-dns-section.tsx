"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe2, Search, X, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { toast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"

interface DnsSettingsData {
  servers?: string
  dynamic_servers?: string
  use_doh_server?: string
  verify_doh_cert?: string
  allow_remote_requests?: string
  max_udp_packet_size?: string
  query_server_timeout?: string
  query_total_timeout?: string
  max_concurrent_queries?: string
  max_concurrent_tcp_sessions?: string
  cache_size?: string
  cache_max_ttl?: string
  cache_used?: string
}

interface DnsCacheData {
  _index?: string
  name?: string
  address?: string
  type?: string
  ttl?: string
  data?: string
  static?: string
}

interface IpDnsSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "settings" | "cache" | "static"

export function IpDnsSection({ deviceId, refreshKey }: IpDnsSectionProps) {
  const { canManageDevices } = useAuth()
  const [settings, setSettings] = useState<DnsSettingsData | null>(null)
  const [cache, setCache] = useState<DnsCacheData[]>([])
  const [staticEntries, setStaticEntries] = useState<DnsCacheData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("settings")
  const [searchQuery, setSearchQuery] = useState("")
  const [flushing, setFlushing] = useState(false)

  // Filter based on search query
  const filteredCache = cache.filter(entry => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      entry.name?.toLowerCase().includes(query) ||
      entry.address?.toLowerCase().includes(query) ||
      entry.data?.toLowerCase().includes(query) ||
      entry.type?.toLowerCase().includes(query)
    )
  })

  const filteredStatic = staticEntries.filter(entry => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      entry.name?.toLowerCase().includes(query) ||
      entry.address?.toLowerCase().includes(query) ||
      entry.data?.toLowerCase().includes(query) ||
      entry.type?.toLowerCase().includes(query)
    )
  })

  const fetchSettings = async () => {
    try {
      const result = await api.executeCommand(deviceId, "/ip/dns/print")
      if (result.success && result.data && Array.isArray(result.data) && result.data.length > 0) {
        setSettings(result.data[0] as DnsSettingsData)
      }
    } catch (err) {
      console.error("Failed to fetch DNS settings:", err)
    }
  }

  const fetchCache = async () => {
    try {
      const result = await api.executeCommand(deviceId, "/ip/dns/cache/print detail")
      if (result.success && result.data) {
        setCache(result.data as DnsCacheData[])
      }
    } catch (err) {
      console.error("Failed to fetch DNS cache:", err)
    }
  }

  const fetchStatic = async () => {
    try {
      const result = await api.executeCommand(deviceId, "/ip/dns/static/print detail")
      if (result.success && result.data) {
        setStaticEntries(result.data as DnsCacheData[])
      }
    } catch (err) {
      console.error("Failed to fetch static DNS:", err)
    }
  }

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (activeTab === "settings") {
        await fetchSettings()
      } else if (activeTab === "cache") {
        await fetchCache()
      } else {
        await fetchStatic()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch DNS data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, activeTab])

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

  const handleTabChange = (tab: TabType) => {
    setActiveTab(tab)
  }

  const handleFlushCache = async () => {
    setFlushing(true)
    try {
      const result = await api.flushDnsCache(deviceId)
      toast({
        title: result.success ? "Success" : "Error",
        description: result.message || "DNS cache flushed successfully",
        variant: result.success ? "default" : "destructive",
      })
      // Refresh cache data after flushing
      if (result.success) {
        await fetchCache()
        await fetchSettings()
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to flush DNS cache",
        variant: "destructive",
      })
    } finally {
      setFlushing(false)
    }
  }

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
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">DNS</h2>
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
          onClick={() => handleTabChange("settings")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "settings" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Settings
        </button>
        <button
          onClick={() => handleTabChange("cache")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "cache" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Cache ({filteredCache.length}{searchQuery && activeTab === "cache" && ` of ${cache.length}`})
        </button>
        <button
          onClick={() => handleTabChange("static")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "static" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Static ({filteredStatic.length}{searchQuery && activeTab === "static" && ` of ${staticEntries.length}`})
        </button>
      </div>

      {activeTab === "settings" && settings && (
        <div className="bg-card rounded-lg p-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
              <h3 className="text-sm font-medium text-foreground flex items-center gap-2">
                <Globe2 className="h-4 w-4 text-foreground" />
                Server Configuration
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Servers:</span>
                  <code className="text-sm text-foreground">{settings.servers || "none"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Dynamic Servers:</span>
                  <code className="text-sm text-foreground">{settings.dynamic_servers || "none"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">DoH Server:</span>
                  <code className="text-sm text-foreground">{settings.use_doh_server || "none"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Allow Remote Requests:</span>
                  <span
                    className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                      settings.allow_remote_requests === "true"
                        ? "bg-secondary text-foreground"
                        : "bg-destructive/10 text-destructive"
                    }`}
                  >
                    {settings.allow_remote_requests === "true" ? "Yes" : "No"}
                  </span>
                </div>
              </div>
            </div>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-foreground">Cache Settings</h3>
                {canManageDevices && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleFlushCache}
                    disabled={flushing}
                  >
                    {flushing ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Flushing...
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-4 w-4 mr-2" />
                        Flush Cache
                      </>
                    )}
                  </Button>
                )}
              </div>
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Cache Size:</span>
                  <code className="text-sm text-foreground">{settings.cache_size || "-"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Cache Used:</span>
                  <code className="text-sm text-foreground">{settings.cache_used || "-"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Cache Max TTL:</span>
                  <code className="text-sm text-foreground">{settings.cache_max_ttl || "-"}</code>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Max Concurrent Queries:</span>
                  <code className="text-sm text-foreground">{settings.max_concurrent_queries || "-"}</code>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {(activeTab === "cache" || activeTab === "static") && (
        <div className="bg-card rounded-lg overflow-hidden">
          {activeTab === "cache" && (
            <div className="flex items-center justify-between p-4 border-b border-border">
              <span className="text-sm text-muted-foreground">
                {filteredCache.length} cached entries
              </span>
              {canManageDevices && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleFlushCache}
                  disabled={flushing}
                >
                  {flushing ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                      Flushing...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-4 w-4 mr-2" />
                      Flush Cache
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Type</th>
                  <th className="p-4 text-left font-medium">Data/Address</th>
                  <th className="p-4 text-left font-medium">TTL</th>
                </tr>
              </thead>
              <tbody>
                {(activeTab === "cache" ? filteredCache : filteredStatic).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      {searchQuery ? `No entries match "${searchQuery}"` : `No ${activeTab} entries found`}
                    </td>
                  </tr>
                ) : (
                  (activeTab === "cache" ? filteredCache : filteredStatic).map((entry, idx) => (
                    <tr
                      key={`${entry.name}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                    >
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry._index || idx}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-foreground">{entry.name || "-"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground uppercase">{entry.type || "A"}</span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-foreground bg-foreground/10 px-2 py-0.5 rounded">
                          {entry.address || entry.data || "-"}
                        </code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{entry.ttl || "-"}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
