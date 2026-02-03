"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Globe, MapPin, Route, Server, Users, Database, ArrowRight, AlertTriangle, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"

interface IpAddress {
  _index?: string
  address?: string
  network?: string
  interface?: string
  dynamic?: string
  disabled?: string
}

interface DhcpLease {
  _index?: string
  address?: string
  mac_address?: string
  host_name?: string
  server?: string
  status?: string
  expires_after?: string
}

interface DhcpServer {
  _index?: string
  name?: string
  interface?: string
  address_pool?: string
  disabled?: string
}

interface IpRoute {
  _index?: string
  dst_address?: string
  gateway?: string
  distance?: string
  active?: string
  dynamic?: string
  static?: string
  disabled?: string
}

interface IpPool {
  _index?: string
  name?: string
  ranges?: string
}

interface ArpEntry {
  _index?: string
  address?: string
  mac_address?: string
  interface?: string
  dynamic?: string
}

interface DnsSettings {
  servers?: string
  "dynamic-servers"?: string
  "allow-remote-requests"?: string
  "cache-size"?: string
  "cache-used"?: string
}

interface IpOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "addresses" | "dhcp" | "routes" | "arp" | "dns"

export function IpOverviewSection({ deviceId, onNavigate }: IpOverviewSectionProps) {
  const [addresses, setAddresses] = useState<IpAddress[]>([])
  const [leases, setLeases] = useState<DhcpLease[]>([])
  const [dhcpServers, setDhcpServers] = useState<DhcpServer[]>([])
  const [routes, setRoutes] = useState<IpRoute[]>([])
  const [pools, setPools] = useState<IpPool[]>([])
  const [arpEntries, setArpEntries] = useState<ArpEntry[]>([])
  const [dns, setDns] = useState<DnsSettings | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [addrResult, leaseResult, serverResult, routeResult, poolResult, arpResult, dnsResult] = await Promise.all([
        api.executeCommand(deviceId, "/ip/address/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/dhcp-server/lease/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/dhcp-server/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/route/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/pool/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/arp/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/ip/dns/print").catch(() => ({ success: false, data: null })),
      ])

      setAddresses(addrResult.success && addrResult.data ? addrResult.data as IpAddress[] : [])
      setLeases(leaseResult.success && leaseResult.data ? leaseResult.data as DhcpLease[] : [])
      setDhcpServers(serverResult.success && serverResult.data ? serverResult.data as DhcpServer[] : [])
      setRoutes(routeResult.success && routeResult.data ? routeResult.data as IpRoute[] : [])
      setPools(poolResult.success && poolResult.data ? poolResult.data as IpPool[] : [])
      setArpEntries(arpResult.success && arpResult.data ? arpResult.data as ArpEntry[] : [])

      if (dnsResult.success && dnsResult.data) {
        const dnsData = Array.isArray(dnsResult.data) ? dnsResult.data[0] : dnsResult.data
        setDns(dnsData as DnsSettings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch IP data")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    onRefresh: () => fetchAllData(false),
  })

  useEffect(() => {
    fetchAllData(true)
  }, [fetchAllData])

  // Calculate stats
  const staticAddresses = addresses.filter(a => a.dynamic !== "true" && a.disabled !== "true").length
  const dynamicAddresses = addresses.filter(a => a.dynamic === "true").length
  const boundLeases = leases.filter(l => l.status === "bound").length
  const waitingLeases = leases.filter(l => l.status === "waiting").length
  const activeServers = dhcpServers.filter(s => s.disabled !== "true").length
  const activeRoutes = routes.filter(r => r.active === "true").length
  const staticRoutes = routes.filter(r => r.static === "true" || r.dynamic !== "true").length
  const dynamicArp = arpEntries.filter(a => a.dynamic === "true").length

  // Parse RouterOS duration format (e.g., "1h30m", "45m", "5d12h") to seconds
  const parseDuration = (duration: string | undefined): number => {
    if (!duration) return Infinity
    let seconds = 0
    const parts = duration.match(/(\d+)([dhms])/g)
    if (!parts) return Infinity
    for (const part of parts) {
      const match = part.match(/(\d+)([dhms])/)
      if (match) {
        const value = parseInt(match[1])
        const unit = match[2]
        switch (unit) {
          case 'd': seconds += value * 86400; break
          case 'h': seconds += value * 3600; break
          case 'm': seconds += value * 60; break
          case 's': seconds += value; break
        }
      }
    }
    return seconds
  }

  // Leases expiring within 1 hour
  const expiringLeases = leases.filter(l => {
    if (l.status !== "bound") return false
    const expiresIn = parseDuration(l.expires_after)
    return expiresIn < 3600 && expiresIn > 0 // less than 1 hour
  })

  // Has DHCP warnings
  const hasDhcpWarnings = waitingLeases > 0 || expiringLeases.length > 0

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
        <Button variant="outline" size="sm" onClick={() => fetchAllData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const tabs: { id: TabType; label: string; icon: React.ElementType }[] = [
    { id: "all", label: "All", icon: Globe },
    { id: "addresses", label: "Addresses", icon: MapPin },
    { id: "dhcp", label: "DHCP", icon: Server },
    { id: "routes", label: "Routes", icon: Route },
    { id: "arp", label: "ARP", icon: Database },
    { id: "dns", label: "DNS", icon: Globe },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">IP Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          onClick={() => setActiveTab("addresses")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "addresses" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${addresses.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Addresses</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{addresses.length}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {staticAddresses} static, {dynamicAddresses} dynamic
          </div>
        </button>

        <button
          onClick={() => setActiveTab("dhcp")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "dhcp" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${leases.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">DHCP Leases</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{boundLeases}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {waitingLeases} waiting, {activeServers} servers
          </div>
        </button>

        <button
          onClick={() => setActiveTab("routes")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "routes" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${routes.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Routes</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{activeRoutes}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {staticRoutes} static, {routes.length - staticRoutes} dynamic
          </div>
        </button>

        <button
          onClick={() => setActiveTab("arp")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "arp" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${arpEntries.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">ARP</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{arpEntries.length}</div>
          <div className="text-xs text-muted-foreground mt-1">{dynamicArp} dynamic</div>
        </button>

        <button
          onClick={() => setActiveTab("dns")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "dns" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${dns?.servers || dns?.["dynamic-servers"] ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">DNS</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">
            {dns?.["allow-remote-requests"] === "true" ? "On" : "Off"}
          </div>
          <div className="text-xs text-muted-foreground mt-1">remote requests</div>
        </button>

        <button
          onClick={() => onNavigate?.("ip-pools")}
          className="bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50"
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${pools.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">IP Pools</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{pools.length}</div>
          <div className="text-xs text-muted-foreground mt-1">configured</div>
        </button>
      </div>

      {/* DHCP Warnings Section */}
      {hasDhcpWarnings && (
        <div className="bg-card rounded-lg p-4 border border-border">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-foreground mb-1">DHCP Lease Warnings</h4>
              <p className="text-sm text-muted-foreground mb-2">
                Some DHCP leases need attention.
              </p>
              <div className="flex flex-wrap gap-2">
                {waitingLeases > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {waitingLeases} expired/released lease{waitingLeases > 1 ? "s" : ""}
                  </span>
                )}
                {expiringLeases.length > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {expiringLeases.length} lease{expiringLeases.length > 1 ? "s" : ""} expiring within 1 hour
                  </span>
                )}
              </div>
              {expiringLeases.length > 0 && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Expiring: {expiringLeases.slice(0, 3).map(l => l.address || l.host_name).join(", ")}
                  {expiringLeases.length > 3 && ` +${expiringLeases.length - 3} more`}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit overflow-x-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 whitespace-nowrap ${
              activeTab === tab.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </button>
        ))}
      </div>

      {/* IP Addresses Section */}
      {(activeTab === "all" || activeTab === "addresses") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">IP Addresses</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-addresses")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {addresses.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <MapPin className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No IP addresses configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">Network</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {addresses.slice(0, activeTab === "all" ? 5 : undefined).map((addr, idx) => (
                    <tr
                      key={`addr-${addr.address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        addr.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{addr.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{addr.network || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{addr.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          addr.dynamic === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {addr.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && addresses.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("addresses")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{addresses.length - 5} more addresses
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* DHCP Section */}
      {(activeTab === "all" || activeTab === "dhcp") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">DHCP Leases</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("dhcp-leases")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {leases.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No DHCP leases</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Address</th>
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">Hostname</th>
                    <th className="p-3 text-left font-medium">Server</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {leases.slice(0, activeTab === "all" ? 5 : undefined).map((lease, idx) => (
                    <tr
                      key={`lease-${lease.address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{lease.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        {lease.mac_address ? (
                          <MacAddress mac={lease.mac_address} className="text-muted-foreground" />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{lease.host_name || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{lease.server || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          lease.status === "bound"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {lease.status || "-"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && leases.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("dhcp")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{leases.length - 5} more leases
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Routes Section */}
      {(activeTab === "all" || activeTab === "routes") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">IP Routes</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-routes")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {routes.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Route className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No routes configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Destination</th>
                    <th className="p-3 text-left font-medium">Gateway</th>
                    <th className="p-3 text-left font-medium">Distance</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {routes.slice(0, activeTab === "all" ? 5 : undefined).map((route, idx) => (
                    <tr
                      key={`route-${route.dst_address}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        route.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{route.dst_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{route.gateway || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{route.distance || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          route.active === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {route.active === "true" ? "Active" : "Inactive"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && routes.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("routes")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{routes.length - 5} more routes
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ARP Section */}
      {activeTab === "arp" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">ARP Table</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-arp")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {arpEntries.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Database className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No ARP entries</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">IP Address</th>
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Type</th>
                  </tr>
                </thead>
                <tbody>
                  {arpEntries.map((entry, idx) => (
                    <tr
                      key={`arp-${entry.address}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <code className="text-sm font-medium text-foreground">{entry.address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{entry.mac_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{entry.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          entry.dynamic === "true"
                            ? "bg-secondary text-muted-foreground"
                            : "bg-secondary text-foreground"
                        }`}>
                          {entry.dynamic === "true" ? "Dynamic" : "Static"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* DNS Section */}
      {activeTab === "dns" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">DNS Configuration</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("ip-dns")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {!dns ? (
            <div className="p-6 text-center text-muted-foreground">
              <Globe className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">DNS configuration not available</p>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Static Servers</div>
                  <code className="text-sm text-foreground">{dns.servers || "None configured"}</code>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Dynamic Servers</div>
                  <code className="text-sm text-foreground">{dns["dynamic-servers"] || "None"}</code>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Allow Remote Requests</div>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    dns["allow-remote-requests"] === "true"
                      ? "bg-secondary text-foreground"
                      : "bg-secondary text-muted-foreground"
                  }`}>
                    {dns["allow-remote-requests"] === "true" ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Cache</div>
                  <span className="text-sm text-foreground">
                    {dns["cache-used"] || "0"} / {dns["cache-size"] || "0"} used
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
