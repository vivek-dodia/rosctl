"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Loader2, RefreshCw, Network, Wifi, Layers, Link2, ArrowRight, Cable, Radio, ArrowDown, ArrowUp } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface InterfaceData {
  _index?: string
  name?: string
  default_name?: string
  type?: string
  mtu?: string
  actual_mtu?: string
  mac_address?: string
  running?: string | boolean
  disabled?: string | boolean
  comment?: string
  last_link_up_time?: string
  link_downs?: string
  rx_byte?: string
  tx_byte?: string
  rx_packet?: string
  tx_packet?: string
}

interface TrafficRate {
  rx: number  // bytes per second
  tx: number
}

interface TrafficHistory {
  [interfaceName: string]: {
    lastRx: number
    lastTx: number
    lastTime: number
    rxHistory: number[]  // last N rate samples
    txHistory: number[]
  }
}

interface VlanInterface {
  _index?: string
  name?: string
  vlan_id?: string
  interface?: string
  running?: string
  disabled?: string
}

interface BondingInterface {
  _index?: string
  name?: string
  mode?: string
  slaves?: string
  running?: string
  disabled?: string
}

interface BridgeInterface {
  _index?: string
  name?: string
  protocol_mode?: string
  running?: string
  disabled?: string
}

interface InterfacesOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

type TabType = "all" | "ethernet" | "vlan" | "bonding" | "bridge" | "wireless" | "tunnel"

const MAX_TRAFFIC_HISTORY = 8

export function InterfacesOverviewSection({ deviceId, onNavigate }: InterfacesOverviewSectionProps) {
  const [interfaces, setInterfaces] = useState<InterfaceData[]>([])
  const [vlans, setVlans] = useState<VlanInterface[]>([])
  const [bonds, setBonds] = useState<BondingInterface[]>([])
  const [bridges, setBridges] = useState<BridgeInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("all")
  const [trafficRates, setTrafficRates] = useState<{ [name: string]: TrafficRate }>({})
  const trafficHistoryRef = useRef<TrafficHistory>({})

  const fetchAllData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)

    try {
      const [ifaceResult, vlanResult, bondResult, bridgeResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/vlan/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bonding/print").catch(() => ({ success: false, data: [] })),
        api.executeCommand(deviceId, "/interface/bridge/print").catch(() => ({ success: false, data: [] })),
      ])

      const ifaceData = ifaceResult.success && ifaceResult.data ? ifaceResult.data as InterfaceData[] : []
      setInterfaces(ifaceData)
      setVlans(vlanResult.success && vlanResult.data ? vlanResult.data as VlanInterface[] : [])
      setBonds(bondResult.success && bondResult.data ? bondResult.data as BondingInterface[] : [])
      setBridges(bridgeResult.success && bridgeResult.data ? bridgeResult.data as BridgeInterface[] : [])

      // Calculate traffic rates
      const now = Date.now()
      const newRates: { [name: string]: TrafficRate } = {}
      const history = trafficHistoryRef.current

      for (const iface of ifaceData) {
        if (!iface.name || !iface.rx_byte || !iface.tx_byte) continue

        const rxBytes = parseInt(iface.rx_byte) || 0
        const txBytes = parseInt(iface.tx_byte) || 0

        if (history[iface.name]) {
          const prev = history[iface.name]
          const timeDelta = (now - prev.lastTime) / 1000 // seconds

          if (timeDelta > 0) {
            const rxRate = Math.max(0, (rxBytes - prev.lastRx) / timeDelta)
            const txRate = Math.max(0, (txBytes - prev.lastTx) / timeDelta)

            newRates[iface.name] = { rx: rxRate, tx: txRate }

            // Update history
            history[iface.name] = {
              lastRx: rxBytes,
              lastTx: txBytes,
              lastTime: now,
              rxHistory: [...prev.rxHistory, rxRate].slice(-MAX_TRAFFIC_HISTORY),
              txHistory: [...prev.txHistory, txRate].slice(-MAX_TRAFFIC_HISTORY),
            }
          }
        } else {
          // First sample - initialize history
          history[iface.name] = {
            lastRx: rxBytes,
            lastTx: txBytes,
            lastTime: now,
            rxHistory: [],
            txHistory: [],
          }
        }
      }

      trafficHistoryRef.current = history
      setTrafficRates(newRates)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch interface data")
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

  const isRunning = (iface: { running?: string | boolean }) => iface.running === "true" || iface.running === true
  const isDisabled = (iface: { disabled?: string | boolean }) => iface.disabled === "true" || iface.disabled === true

  // Calculate stats
  const totalInterfaces = interfaces.length
  const runningInterfaces = interfaces.filter(i => isRunning(i) && !isDisabled(i)).length
  const downInterfaces = interfaces.filter(i => !isRunning(i) && !isDisabled(i)).length
  const disabledInterfaces = interfaces.filter(i => isDisabled(i)).length

  // Group by type
  const etherInterfaces = interfaces.filter(i => i.type === "ether")
  const wlanInterfaces = interfaces.filter(i => i.type === "wlan" || i.type === "wireless")
  const tunnelInterfaces = interfaces.filter(i =>
    i.type === "gre-tunnel" || i.type === "ipip-tunnel" || i.type === "eoip-tunnel" ||
    i.type === "l2tp-in" || i.type === "l2tp-out" || i.type === "pptp-in" || i.type === "pptp-out" ||
    i.type === "sstp-in" || i.type === "sstp-out" || i.type === "ovpn-in" || i.type === "ovpn-out"
  )

  const etherUp = etherInterfaces.filter(i => isRunning(i)).length
  const vlanUp = vlans.filter(v => v.running === "true").length
  const bondUp = bonds.filter(b => b.running === "true").length
  const bridgeUp = bridges.filter(b => b.running === "true").length
  const wlanUp = wlanInterfaces.filter(i => isRunning(i)).length

  const getInterfaceIcon = (type?: string) => {
    if (type === "wlan" || type === "wireless") return <Wifi className="h-4 w-4" />
    if (type === "vlan") return <Layers className="h-4 w-4" />
    if (type === "bonding") return <Link2 className="h-4 w-4" />
    if (type === "bridge") return <Cable className="h-4 w-4" />
    return <Network className="h-4 w-4" />
  }

  const formatRate = (bytesPerSecond: number): string => {
    if (bytesPerSecond < 1024) return `${bytesPerSecond.toFixed(0)} B/s`
    if (bytesPerSecond < 1024 * 1024) return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`
    if (bytesPerSecond < 1024 * 1024 * 1024) return `${(bytesPerSecond / 1024 / 1024).toFixed(1)} MB/s`
    return `${(bytesPerSecond / 1024 / 1024 / 1024).toFixed(2)} GB/s`
  }

  // Calculate total throughput for overview
  const totalRxRate = Object.values(trafficRates).reduce((sum, r) => sum + r.rx, 0)
  const totalTxRate = Object.values(trafficRates).reduce((sum, r) => sum + r.tx, 0)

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
    { id: "all", label: "All", icon: Network },
    { id: "ethernet", label: "Ethernet", icon: Network },
    { id: "vlan", label: "VLANs", icon: Layers },
    { id: "bonding", label: "Bonding", icon: Link2 },
    { id: "bridge", label: "Bridge", icon: Cable },
    { id: "wireless", label: "Wireless", icon: Wifi },
    { id: "tunnel", label: "Tunnels", icon: Radio },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Interfaces Overview</h2>
        <Button variant="outline" size="sm" onClick={() => fetchAllData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          onClick={() => setActiveTab("all")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "all" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${runningInterfaces > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Total</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{totalInterfaces}</div>
          <div className="text-xs text-muted-foreground mt-1">
            {runningInterfaces} up, {downInterfaces} down
          </div>
          {(totalRxRate > 0 || totalTxRate > 0) && (
            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-border text-xs">
              <span className="flex items-center gap-1 text-muted-foreground">
                <ArrowDown className="h-3 w-3" />
                {formatRate(totalRxRate)}
              </span>
              <span className="flex items-center gap-1 text-muted-foreground">
                <ArrowUp className="h-3 w-3" />
                {formatRate(totalTxRate)}
              </span>
            </div>
          )}
        </button>

        <button
          onClick={() => setActiveTab("ethernet")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "ethernet" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${etherUp > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Ethernet</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{etherUp}/{etherInterfaces.length}</div>
          <div className="text-xs text-muted-foreground mt-1">ports up</div>
        </button>

        <button
          onClick={() => setActiveTab("vlan")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "vlan" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${vlans.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">VLANs</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{vlanUp}/{vlans.length}</div>
          <div className="text-xs text-muted-foreground mt-1">running</div>
        </button>

        <button
          onClick={() => setActiveTab("bonding")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "bonding" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${bonds.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Bonding</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{bondUp}/{bonds.length}</div>
          <div className="text-xs text-muted-foreground mt-1">active</div>
        </button>

        <button
          onClick={() => setActiveTab("bridge")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "bridge" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${bridges.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Bridges</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{bridgeUp}/{bridges.length}</div>
          <div className="text-xs text-muted-foreground mt-1">running</div>
        </button>

        <button
          onClick={() => setActiveTab("wireless")}
          className={`bg-card rounded-lg p-4 text-left transition-all hover:bg-secondary/50 ${activeTab === "wireless" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="flex items-center gap-2 mb-2">
            <div className={`w-2 h-2 rounded-full ${wlanInterfaces.length > 0 ? "bg-foreground" : "bg-muted-foreground/30"}`} />
            <span className="text-sm text-muted-foreground">Wireless</span>
          </div>
          <div className="text-2xl font-semibold text-foreground">{wlanUp}/{wlanInterfaces.length}</div>
          <div className="text-xs text-muted-foreground mt-1">active</div>
        </button>
      </div>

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

      {/* All Interfaces / Ethernet Section */}
      {(activeTab === "all" || activeTab === "ethernet") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">
              {activeTab === "all" ? "All Interfaces" : "Ethernet Interfaces"}
            </h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("interfaces")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {(activeTab === "all" ? interfaces : etherInterfaces).length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Network className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No interfaces found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Type</th>
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(activeTab === "all" ? interfaces.slice(0, 8) : etherInterfaces).map((iface, idx) => (
                    <tr
                      key={`iface-${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        isDisabled(iface) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          {getInterfaceIcon(iface.type)}
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground capitalize">{iface.type || "-"}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{iface.mac_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(iface)
                            ? "bg-secondary text-muted-foreground"
                            : isRunning(iface)
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}>
                          {isDisabled(iface) ? "disabled" : isRunning(iface) ? "up" : "down"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && interfaces.length > 8 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => onNavigate?.("interfaces")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{interfaces.length - 8} more interfaces
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* VLANs Section */}
      {(activeTab === "all" || activeTab === "vlan") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">VLANs</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("vlans")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {vlans.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Layers className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No VLAN interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">VLAN ID</th>
                    <th className="p-3 text-left font-medium">Interface</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {vlans.slice(0, activeTab === "all" ? 5 : undefined).map((vlan, idx) => (
                    <tr
                      key={`vlan-${vlan.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        vlan.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Layers className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{vlan.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {vlan.vlan_id || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{vlan.interface || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          vlan.running === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {vlan.running === "true" ? "Running" : "Stopped"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && vlans.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("vlan")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{vlans.length - 5} more VLANs
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bonding Section */}
      {(activeTab === "all" || activeTab === "bonding") && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bonding Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bonding")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {bonds.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Link2 className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bonding interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Mode</th>
                    <th className="p-3 text-left font-medium">Slaves</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bonds.slice(0, activeTab === "all" ? 5 : undefined).map((bond, idx) => (
                    <tr
                      key={`bond-${bond.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        bond.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Link2 className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{bond.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {bond.mode || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{bond.slaves || "none"}</code>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          bond.running === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {bond.running === "true" ? "Running" : "Stopped"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {activeTab === "all" && bonds.length > 5 && (
                <div className="p-3 border-t border-border">
                  <button
                    onClick={() => setActiveTab("bonding")}
                    className="text-sm text-muted-foreground hover:text-foreground"
                  >
                    +{bonds.length - 5} more bonds
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bridge Section */}
      {activeTab === "bridge" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Bridge Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("bridge")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {bridges.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Cable className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No bridge interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Protocol Mode</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {bridges.map((bridge, idx) => (
                    <tr
                      key={`bridge-${bridge.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        bridge.disabled === "true" ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Cable className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{bridge.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{bridge.protocol_mode || "none"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          bridge.running === "true"
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {bridge.running === "true" ? "Running" : "Stopped"}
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

      {/* Wireless Section */}
      {activeTab === "wireless" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Wireless Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("wireless")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {wlanInterfaces.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Wifi className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No wireless interfaces found</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">MAC Address</th>
                    <th className="p-3 text-left font-medium">MTU</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {wlanInterfaces.map((iface, idx) => (
                    <tr
                      key={`wlan-${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        isDisabled(iface) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Wifi className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-muted-foreground">{iface.mac_address || "-"}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{iface.actual_mtu || iface.mtu || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(iface)
                            ? "bg-secondary text-muted-foreground"
                            : isRunning(iface)
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}>
                          {isDisabled(iface) ? "disabled" : isRunning(iface) ? "up" : "down"}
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

      {/* Tunnels Section */}
      {activeTab === "tunnel" && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h3 className="font-medium text-foreground">Tunnel Interfaces</h3>
            {onNavigate && (
              <button
                onClick={() => onNavigate("tunnels")}
                className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                View all <ArrowRight className="h-3 w-3" />
              </button>
            )}
          </div>
          {tunnelInterfaces.length === 0 ? (
            <div className="p-6 text-center text-muted-foreground">
              <Radio className="h-8 w-8 mx-auto mb-2 opacity-50" />
              <p className="text-sm">No tunnel interfaces configured</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Name</th>
                    <th className="p-3 text-left font-medium">Type</th>
                    <th className="p-3 text-left font-medium">MTU</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {tunnelInterfaces.map((iface, idx) => (
                    <tr
                      key={`tunnel-${iface.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        isDisabled(iface) ? "opacity-50" : ""
                      }`}
                    >
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <Radio className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium text-foreground">{iface.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground capitalize">{iface.type || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{iface.actual_mtu || iface.mtu || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(iface)
                            ? "bg-secondary text-muted-foreground"
                            : isRunning(iface)
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}>
                          {isDisabled(iface) ? "disabled" : isRunning(iface) ? "up" : "down"}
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
    </div>
  )
}
