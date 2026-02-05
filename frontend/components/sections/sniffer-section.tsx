"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Search, Network, HardDrive, Filter, Play, Square, Settings, Save, X, Zap } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { toast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"

interface SnifferSettings {
  streaming_enabled?: string
  streaming_server?: string
  streaming_port?: string
  filter_interface?: string
  filter_ip_address?: string
  filter_ip_protocol?: string
  filter_port?: string
  filter_mac_address?: string
  filter_mac_protocol?: string
  filter_direction?: string
  filter_operator_between_entries?: string
  file_name?: string
  file_limit?: string
  memory_limit?: string
  only_headers?: string
  memory_scroll?: string
  running?: string
}

interface CapturedPacket {
  ".id"?: string
  time?: string
  interface?: string
  direction?: string
  dir?: string
  src_address?: string
  dst_address?: string
  src_mac?: string
  dst_mac?: string
  ip_protocol?: string
  src_port?: string
  dst_port?: string
  size?: string
  data?: string
  cpu?: string
  vlan?: string
  protocol?: string
}

interface NetworkInterface {
  ".id"?: string
  name?: string
  type?: string
  disabled?: string
  running?: string
}

interface SnifferSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SnifferSection({ deviceId, refreshKey }: SnifferSectionProps) {
  const { canManageDevices } = useAuth()
  const [settings, setSettings] = useState<SnifferSettings | null>(null)
  const [interfaces, setInterfaces] = useState<NetworkInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState(false)

  // Settings dialog state
  const [settingsDialogOpen, setSettingsDialogOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  // Form state for settings
  const [formFilterInterface, setFormFilterInterface] = useState("all")
  const [formFilterIpAddress, setFormFilterIpAddress] = useState("")
  const [formFilterIpProtocol, setFormFilterIpProtocol] = useState("")
  const [formFilterPort, setFormFilterPort] = useState("")
  const [formFilterMacAddress, setFormFilterMacAddress] = useState("")
  const [formFilterDirection, setFormFilterDirection] = useState("any")
  const [formMemoryLimit, setFormMemoryLimit] = useState("100KiB")
  const [formFileLimit, setFormFileLimit] = useState("1000KiB")
  const [formFileName, setFormFileName] = useState("")
  const [formOnlyHeaders, setFormOnlyHeaders] = useState(false)
  const [formStreamingEnabled, setFormStreamingEnabled] = useState(false)
  const [formStreamingServer, setFormStreamingServer] = useState("")
  const [formStreamingPort, setFormStreamingPort] = useState("37008")

  // Quick capture state
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false)
  const [quickCaptureRunning, setQuickCaptureRunning] = useState(false)
  const [quickCapturePackets, setQuickCapturePackets] = useState<CapturedPacket[]>([])
  const [quickCaptureError, setQuickCaptureError] = useState<string | null>(null)
  const [quickDuration, setQuickDuration] = useState("5")
  const [quickInterface, setQuickInterface] = useState("all")
  const [quickIpAddress, setQuickIpAddress] = useState("")
  const [quickPort, setQuickPort] = useState("")
  const [quickProtocol, setQuickProtocol] = useState("")
  const [quickMacProtocol, setQuickMacProtocol] = useState("")

  const runQuickCapture = useCallback(async () => {
    setQuickCaptureRunning(true)
    setQuickCapturePackets([])
    setQuickCaptureError(null)

    // Build the command with filters
    // Quote values that may contain spaces
    const quoteIfNeeded = (val: string) => val.includes(" ") ? `"${val}"` : val

    const params: string[] = []
    params.push(`duration=${quickDuration}`)
    if (quickInterface && quickInterface !== "all") {
      params.push(`interface=${quoteIfNeeded(quickInterface)}`)
    }
    if (quickIpAddress) {
      params.push(`ip-address=${quoteIfNeeded(quickIpAddress)}`)
    }
    if (quickPort) {
      params.push(`port=${quoteIfNeeded(quickPort)}`)
    }
    if (quickProtocol) {
      params.push(`ip-protocol=${quoteIfNeeded(quickProtocol)}`)
    }
    if (quickMacProtocol) {
      params.push(`mac-protocol=${quoteIfNeeded(quickMacProtocol)}`)
    }

    const command = `/tool/sniffer/quick ${params.join(" ")}`

    try {
      const result = await api.terminalExecute(deviceId, command)
      if (result.success && result.data && Array.isArray(result.data)) {
        // Map the data to our CapturedPacket format
        const packets = result.data.map((item: Record<string, string>) => ({
          time: item.time || item["time"],
          interface: item.interface || item["interface"],
          direction: item.dir || item["dir"],
          src_address: item["src-address"] || item.src_address,
          dst_address: item["dst-address"] || item.dst_address,
          src_mac: item["src-mac"] || item.src_mac,
          dst_mac: item["dst-mac"] || item.dst_mac,
          ip_protocol: item.protocol || item["protocol"],
          size: item.size || item["size"],
          vlan: item.vlan || item["vlan"],
        }))
        setQuickCapturePackets(packets)
      } else if (result.error) {
        setQuickCaptureError(result.error)
      } else {
        setQuickCapturePackets([])
      }
    } catch (err) {
      setQuickCaptureError(err instanceof Error ? err.message : "Failed to run quick capture")
    } finally {
      setQuickCaptureRunning(false)
    }
  }, [deviceId, quickDuration, quickInterface, quickIpAddress, quickPort, quickProtocol, quickMacProtocol])

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [snifferResult, interfacesResult] = await Promise.all([
        api.executeCommand(deviceId, "/tool/sniffer/print"),
        api.executeCommand(deviceId, "/interface/print")
      ])

      if (snifferResult.success && snifferResult.data) {
        const data = Array.isArray(snifferResult.data) ? snifferResult.data[0] : snifferResult.data
        setSettings(data as SnifferSettings)
      }
      if (interfacesResult.success && interfacesResult.data) {
        setInterfaces(interfacesResult.data as NetworkInterface[])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch sniffer settings")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 5000, // More frequent refresh when sniffer might be running
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(false)
    }
  }, [refreshKey, fetchData])

  const handleStartStop = async () => {
    setActionLoading(true)
    try {
      const action = settings?.running === "true" ? "stop" : "start"
      await api.terminalExecute(deviceId, `/tool/sniffer/${action}`)
      toast({
        title: "Success",
        description: `Sniffer ${action === "start" ? "started" : "stopped"}`,
      })
      // Fetch immediately to update status
      await fetchData(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : `Failed to ${settings?.running === "true" ? "stop" : "start"} sniffer`,
        variant: "destructive",
      })
    } finally {
      setActionLoading(false)
    }
  }

  const openSettingsDialog = () => {
    // Initialize form with current settings
    setFormFilterInterface(settings?.filter_interface || "all")
    setFormFilterIpAddress(settings?.filter_ip_address || "")
    setFormFilterIpProtocol(settings?.filter_ip_protocol || "")
    setFormFilterPort(settings?.filter_port || "")
    setFormFilterMacAddress(settings?.filter_mac_address || "")
    setFormFilterDirection(settings?.filter_direction || "any")
    setFormMemoryLimit(settings?.memory_limit || "100KiB")
    setFormFileLimit(settings?.file_limit || "1000KiB")
    setFormFileName(settings?.file_name || "")
    setFormOnlyHeaders(settings?.only_headers === "true")
    setFormStreamingEnabled(settings?.streaming_enabled === "true")
    setFormStreamingServer(settings?.streaming_server || "")
    setFormStreamingPort(settings?.streaming_port || "37008")
    setSettingsDialogOpen(true)
  }

  const handleSaveSettings = async () => {
    setSaving(true)
    try {
      // Build command with only changed/non-empty values
      const params: string[] = []

      if (formFilterInterface && formFilterInterface !== "all") {
        params.push(`filter-interface=${formFilterInterface}`)
      }
      if (formFilterIpAddress) {
        params.push(`filter-ip-address=${formFilterIpAddress}`)
      }
      if (formFilterIpProtocol) {
        params.push(`filter-ip-protocol=${formFilterIpProtocol}`)
      }
      if (formFilterPort) {
        params.push(`filter-port=${formFilterPort}`)
      }
      if (formFilterMacAddress) {
        params.push(`filter-mac-address=${formFilterMacAddress}`)
      }
      if (formFilterDirection && formFilterDirection !== "any") {
        params.push(`filter-direction=${formFilterDirection}`)
      }
      if (formMemoryLimit) {
        params.push(`memory-limit=${formMemoryLimit}`)
      }
      if (formFileLimit) {
        params.push(`file-limit=${formFileLimit}`)
      }
      if (formFileName) {
        params.push(`file-name=${formFileName}`)
      }
      params.push(`only-headers=${formOnlyHeaders ? "yes" : "no"}`)
      params.push(`streaming-enabled=${formStreamingEnabled ? "yes" : "no"}`)

      if (formStreamingEnabled) {
        if (formStreamingServer) {
          params.push(`streaming-server=${formStreamingServer}`)
        }
        if (formStreamingPort) {
          params.push(`streaming-port=${formStreamingPort}`)
        }
      }

      const command = `/tool/sniffer/set ${params.join(" ")}`
      await api.terminalExecute(deviceId, command)

      toast({
        title: "Success",
        description: "Sniffer settings updated",
      })
      setSettingsDialogOpen(false)
      fetchData(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to save settings",
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleQuickFilter = async (filterType: string, value: string) => {
    setActionLoading(true)
    try {
      await api.terminalExecute(deviceId, `/tool/sniffer/set ${filterType}=${value}`)
      toast({
        title: "Success",
        description: "Filter updated",
      })
      fetchData(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update filter",
        variant: "destructive",
      })
    } finally {
      setActionLoading(false)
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
      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
        <p className="text-destructive mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const isRunning = settings?.running === "true"
  const isStreaming = settings?.streaming_enabled === "true"
  const hasActiveFilters = !!(
    settings?.filter_ip_address ||
    settings?.filter_port ||
    settings?.filter_mac_address ||
    (settings?.filter_interface && settings.filter_interface !== "all") ||
    (settings?.filter_direction && settings.filter_direction !== "any") ||
    settings?.filter_ip_protocol
  )

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Packet Sniffer
        </h2>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => setQuickCaptureOpen(true)}
          >
            <Zap className="h-4 w-4 mr-2" />
            Quick Capture
          </Button>
          <Button variant="outline" size="sm" onClick={openSettingsDialog}>
            <Settings className="h-4 w-4 mr-2" />
            Settings
          </Button>
          <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {!settings ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Search className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>Packet sniffer not available</p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Main Control Card */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-4">
              <div className={`p-3 rounded-xl ${isRunning ? "bg-green-500/10" : "bg-secondary"}`}>
                <Search className={`h-6 w-6 ${isRunning ? "text-green-500" : "text-muted-foreground"}`} />
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3">
                  <span className="font-medium text-foreground text-lg">Packet Capture</span>
                  <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                    isRunning
                      ? "bg-green-500/10 text-green-500"
                      : "bg-secondary text-muted-foreground"
                  }`}>
                    {isRunning ? "Running" : "Stopped"}
                  </span>
                  {hasActiveFilters && (
                    <span className="px-2 py-0.5 rounded text-xs font-medium bg-blue-500/10 text-blue-500">
                      Filters Active
                    </span>
                  )}
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {isRunning
                    ? "Capturing network traffic..."
                    : "Configure filters and start capture"}
                </p>
              </div>
              {canManageDevices && (
                <Button
                  onClick={handleStartStop}
                  disabled={actionLoading}
                  className={isRunning
                    ? "bg-destructive hover:bg-destructive/90 text-white"
                    : "bg-foreground text-background hover:bg-foreground/90"
                  }
                >
                  {actionLoading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : isRunning ? (
                    <Square className="h-4 w-4 mr-2" />
                  ) : (
                    <Play className="h-4 w-4 mr-2" />
                  )}
                  {isRunning ? "Stop" : "Start"}
                </Button>
              )}
            </div>

            {/* Quick Stats */}
            <div className="grid grid-cols-3 gap-3 mt-4 pt-4 border-t border-border">
              <div>
                <div className="text-sm text-muted-foreground">Memory Limit</div>
                <div className="text-foreground font-medium">{settings.memory_limit || "100KiB"}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">File Limit</div>
                <div className="text-foreground font-medium">{settings.file_limit || "1000KiB"}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Headers Only</div>
                <div className={settings.only_headers === "true" ? "text-foreground font-medium" : "text-muted-foreground"}>
                  {settings.only_headers === "true" ? "Yes" : "No"}
                </div>
              </div>
            </div>
          </div>

          {/* Active Filters */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">Capture Filters</span>
              </div>
              {hasActiveFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleQuickFilter("filter-interface", "")}
                  className="text-xs text-muted-foreground hover:text-foreground"
                  disabled={actionLoading || isRunning}
                >
                  <X className="h-3 w-3 mr-1" />
                  Clear All
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Interface</div>
                <div className="text-foreground font-mono text-sm mt-1">
                  {settings.filter_interface || "all"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">IP Address</div>
                <div className="text-foreground font-mono text-sm mt-1">
                  {settings.filter_ip_address || "any"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Protocol</div>
                <div className="text-foreground text-sm mt-1">
                  {settings.filter_ip_protocol || "any"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Port</div>
                <div className="text-foreground text-sm mt-1">
                  {settings.filter_port || "any"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">MAC Address</div>
                <div className="text-foreground font-mono text-sm mt-1">
                  {settings.filter_mac_address || "any"}
                </div>
              </div>
              <div className="p-3 bg-secondary rounded-lg">
                <div className="text-xs text-muted-foreground uppercase tracking-wide">Direction</div>
                <div className="text-foreground text-sm mt-1 capitalize">
                  {settings.filter_direction || "any"}
                </div>
              </div>
            </div>
          </div>

          {/* Streaming Section */}
          <div className="bg-card rounded-lg p-4">
            <div className="flex items-center gap-3 mb-4">
              <div className={`p-2 rounded-lg ${isStreaming ? "bg-secondary" : "bg-secondary"}`}>
                <Network className={`h-4 w-4 ${isStreaming ? "text-foreground" : "text-muted-foreground"}`} />
              </div>
              <div className="flex-1">
                <span className="font-medium text-foreground">Streaming Output</span>
                <span className={`ml-3 px-2 py-0.5 rounded text-xs font-medium ${
                  isStreaming
                    ? "bg-green-500/10 text-green-500"
                    : "bg-secondary text-muted-foreground"
                }`}>
                  {isStreaming ? "Enabled" : "Disabled"}
                </span>
              </div>
            </div>

            {isStreaming ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-xs text-muted-foreground uppercase tracking-wide">Server</div>
                  <code className="text-foreground text-sm mt-1 block">
                    {settings.streaming_server || "-"}
                  </code>
                </div>
                <div className="p-3 bg-secondary rounded-lg">
                  <div className="text-xs text-muted-foreground uppercase tracking-wide">Port</div>
                  <div className="text-foreground text-sm mt-1">
                    {settings.streaming_port || "37008"}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Enable streaming to send captured packets to a remote server in real-time.
              </p>
            )}
          </div>

          {/* File Storage */}
          {settings.file_name && (
            <div className="bg-card rounded-lg p-4">
              <div className="flex items-center gap-2 mb-3">
                <HardDrive className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium text-foreground">File Storage</span>
              </div>
              <code className="text-sm text-foreground bg-secondary px-3 py-2 rounded-lg block">
                {settings.file_name}
              </code>
            </div>
          )}

        </div>
      )}

      {/* Settings Dialog */}
      <Dialog open={settingsDialogOpen} onOpenChange={setSettingsDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Sniffer Settings</DialogTitle>
          </DialogHeader>

          <div className="space-y-6 py-4">
            {/* Capture Filters */}
            <div>
              <h4 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                <Filter className="h-4 w-4" />
                Capture Filters
              </h4>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="filter-interface" className="text-sm text-muted-foreground">
                      Interface
                    </Label>
                    <Select value={formFilterInterface} onValueChange={setFormFilterInterface}>
                      <SelectTrigger className="bg-secondary border-0">
                        <SelectValue placeholder="All interfaces" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Interfaces</SelectItem>
                        {interfaces
                          .filter(iface => iface.name && iface.disabled !== "true")
                          .map(iface => (
                            <SelectItem key={iface.name} value={iface.name!}>
                              {iface.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="filter-direction" className="text-sm text-muted-foreground">
                      Direction
                    </Label>
                    <Select value={formFilterDirection} onValueChange={setFormFilterDirection}>
                      <SelectTrigger className="bg-secondary border-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="any">Any</SelectItem>
                        <SelectItem value="rx">RX (Receive)</SelectItem>
                        <SelectItem value="tx">TX (Transmit)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="filter-ip" className="text-sm text-muted-foreground">
                      IP Address
                    </Label>
                    <Input
                      id="filter-ip"
                      value={formFilterIpAddress}
                      onChange={(e) => setFormFilterIpAddress(e.target.value)}
                      placeholder="e.g., 192.168.1.0/24"
                      className="bg-secondary border-0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="filter-port" className="text-sm text-muted-foreground">
                      Port
                    </Label>
                    <Input
                      id="filter-port"
                      value={formFilterPort}
                      onChange={(e) => setFormFilterPort(e.target.value)}
                      placeholder="e.g., 80 or 80-443"
                      className="bg-secondary border-0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="filter-protocol" className="text-sm text-muted-foreground">
                      IP Protocol
                    </Label>
                    <Input
                      id="filter-protocol"
                      value={formFilterIpProtocol}
                      onChange={(e) => setFormFilterIpProtocol(e.target.value)}
                      placeholder="e.g., tcp, udp, icmp"
                      className="bg-secondary border-0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="filter-mac" className="text-sm text-muted-foreground">
                      MAC Address
                    </Label>
                    <Input
                      id="filter-mac"
                      value={formFilterMacAddress}
                      onChange={(e) => setFormFilterMacAddress(e.target.value)}
                      placeholder="e.g., AA:BB:CC:DD:EE:FF"
                      className="bg-secondary border-0"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* General Settings */}
            <div>
              <h4 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                <Settings className="h-4 w-4" />
                General Settings
              </h4>
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="memory-limit" className="text-sm text-muted-foreground">
                      Memory Limit
                    </Label>
                    <Input
                      id="memory-limit"
                      value={formMemoryLimit}
                      onChange={(e) => setFormMemoryLimit(e.target.value)}
                      placeholder="100KiB"
                      className="bg-secondary border-0"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="file-limit" className="text-sm text-muted-foreground">
                      File Limit
                    </Label>
                    <Input
                      id="file-limit"
                      value={formFileLimit}
                      onChange={(e) => setFormFileLimit(e.target.value)}
                      placeholder="1000KiB"
                      className="bg-secondary border-0"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="file-name" className="text-sm text-muted-foreground">
                    File Name (optional)
                  </Label>
                  <Input
                    id="file-name"
                    value={formFileName}
                    onChange={(e) => setFormFileName(e.target.value)}
                    placeholder="e.g., capture.pcap"
                    className="bg-secondary border-0"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="only-headers"
                    checked={formOnlyHeaders}
                    onChange={(e) => setFormOnlyHeaders(e.target.checked)}
                    className="h-4 w-4 rounded border-border"
                  />
                  <Label htmlFor="only-headers" className="text-sm text-muted-foreground cursor-pointer">
                    Capture only headers (smaller memory usage)
                  </Label>
                </div>
              </div>
            </div>

            {/* Streaming Settings */}
            <div>
              <h4 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                <Network className="h-4 w-4" />
                Streaming
              </h4>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="streaming-enabled"
                    checked={formStreamingEnabled}
                    onChange={(e) => setFormStreamingEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-border"
                  />
                  <Label htmlFor="streaming-enabled" className="text-sm text-muted-foreground cursor-pointer">
                    Enable streaming output
                  </Label>
                </div>

                {formStreamingEnabled && (
                  <div className="grid grid-cols-2 gap-3 mt-3">
                    <div className="space-y-2">
                      <Label htmlFor="streaming-server" className="text-sm text-muted-foreground">
                        Server Address
                      </Label>
                      <Input
                        id="streaming-server"
                        value={formStreamingServer}
                        onChange={(e) => setFormStreamingServer(e.target.value)}
                        placeholder="192.168.1.100"
                        className="bg-secondary border-0"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="streaming-port" className="text-sm text-muted-foreground">
                        Port
                      </Label>
                      <Input
                        id="streaming-port"
                        value={formStreamingPort}
                        onChange={(e) => setFormStreamingPort(e.target.value)}
                        placeholder="37008"
                        className="bg-secondary border-0"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setSettingsDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            {canManageDevices && (
              <Button
                onClick={handleSaveSettings}
                disabled={saving}
                className="bg-foreground text-background hover:bg-foreground/90"
              >
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4 mr-2" />
                    Save Settings
                  </>
                )}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Quick Capture Dialog */}
      <Dialog open={quickCaptureOpen} onOpenChange={(open) => {
        if (!quickCaptureRunning) {
          setQuickCaptureOpen(open)
          if (!open) {
            setQuickCapturePackets([])
            setQuickCaptureError(null)
          }
        }
      }}>
        <DialogContent className="!max-w-[96vw] !w-[96vw] !h-[90vh] overflow-hidden flex flex-col !p-0 !gap-0">
          <DialogHeader className="sr-only">
            <DialogTitle>Quick Capture</DialogTitle>
          </DialogHeader>
          {/* Header Bar */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-border bg-card">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-secondary">
                <Zap className="h-5 w-5 text-foreground" />
              </div>
              <div>
                <h2 className="text-lg font-semibold text-foreground">Quick Capture</h2>
                <p className="text-sm text-muted-foreground">Live packet capture with filters</p>
              </div>
            </div>
            {quickCapturePackets.length > 0 && !quickCaptureRunning && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-secondary rounded-lg">
                <Search className="h-4 w-4 text-muted-foreground" />
                <span className="text-sm font-medium text-foreground">{quickCapturePackets.length}</span>
                <span className="text-sm text-muted-foreground">packets</span>
              </div>
            )}
          </div>

          {/* Toolbar */}
          <div className="flex items-end gap-3 px-6 py-4 bg-secondary/30 border-b border-border">
            <div className="flex items-end gap-3 flex-1">
              <div className="w-24">
                <Label className="text-xs text-muted-foreground mb-1.5 block">Duration</Label>
                <div className="relative">
                  <Input
                    value={quickDuration}
                    onChange={(e) => setQuickDuration(e.target.value)}
                    placeholder="5"
                    className="bg-background border border-border h-9 pr-6"
                    disabled={quickCaptureRunning}
                  />
                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">s</span>
                </div>
              </div>
              <div className="w-40">
                <Label className="text-xs text-muted-foreground mb-1.5 block">Interface</Label>
                <Select value={quickInterface} onValueChange={setQuickInterface} disabled={quickCaptureRunning}>
                  <SelectTrigger className="bg-background border border-border h-9">
                    <SelectValue placeholder="All" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Interfaces</SelectItem>
                    {interfaces
                      .filter(iface => iface.name && iface.disabled !== "true")
                      .map(iface => (
                        <SelectItem key={iface.name} value={iface.name!}>
                          {iface.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="w-36">
                <Label className="text-xs text-muted-foreground mb-1.5 block">IP Address</Label>
                <Input
                  value={quickIpAddress}
                  onChange={(e) => setQuickIpAddress(e.target.value)}
                  placeholder="any"
                  className="bg-background border border-border h-9"
                  disabled={quickCaptureRunning}
                />
              </div>
              <div className="w-24">
                <Label className="text-xs text-muted-foreground mb-1.5 block">Port</Label>
                <Input
                  value={quickPort}
                  onChange={(e) => setQuickPort(e.target.value)}
                  placeholder="any"
                  className="bg-background border border-border h-9"
                  disabled={quickCaptureRunning}
                />
              </div>
              <div className="w-32">
                <Label className="text-xs text-muted-foreground mb-1.5 block">IP Protocol</Label>
                <Select value={quickProtocol || "_any"} onValueChange={(v) => setQuickProtocol(v === "_any" ? "" : v)} disabled={quickCaptureRunning}>
                  <SelectTrigger className="bg-background border border-border h-9">
                    <SelectValue placeholder="Any" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_any">Any</SelectItem>
                    <SelectItem value="tcp">TCP</SelectItem>
                    <SelectItem value="udp">UDP</SelectItem>
                    <SelectItem value="icmp">ICMP</SelectItem>
                    <SelectItem value="gre">GRE</SelectItem>
                    <SelectItem value="ipip">IPIP</SelectItem>
                    <SelectItem value="ospf">OSPF</SelectItem>
                    <SelectItem value="ipsec-esp">IPsec ESP</SelectItem>
                    <SelectItem value="ipsec-ah">IPsec AH</SelectItem>
                    <SelectItem value="ipv6">IPv6</SelectItem>
                    <SelectItem value="sctp">SCTP</SelectItem>
                    <SelectItem value="vrrp">VRRP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="w-36">
                <Label className="text-xs text-muted-foreground mb-1.5 block">MAC Protocol</Label>
                <Select value={quickMacProtocol || "_any"} onValueChange={(v) => setQuickMacProtocol(v === "_any" ? "" : v)} disabled={quickCaptureRunning}>
                  <SelectTrigger className="bg-background border border-border h-9">
                    <SelectValue placeholder="Any" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="_any">Any</SelectItem>
                    <SelectItem value="ip">IP</SelectItem>
                    <SelectItem value="ipv6">IPv6</SelectItem>
                    <SelectItem value="arp">ARP</SelectItem>
                    <SelectItem value="rarp">RARP</SelectItem>
                    <SelectItem value="vlan">VLAN</SelectItem>
                    <SelectItem value="service-vlan">Service VLAN</SelectItem>
                    <SelectItem value="mpls-unicast">MPLS Unicast</SelectItem>
                    <SelectItem value="mpls-multicast">MPLS Multicast</SelectItem>
                    <SelectItem value="pppoe">PPPoE</SelectItem>
                    <SelectItem value="pppoe-discovery">PPPoE Discovery</SelectItem>
                    <SelectItem value="lldp">LLDP</SelectItem>
                    <SelectItem value="lacp">LACP</SelectItem>
                    <SelectItem value="802.2">802.2</SelectItem>
                    <SelectItem value="dot1x">802.1X</SelectItem>
                    <SelectItem value="macsec">MACsec</SelectItem>
                    <SelectItem value="loop-protect">Loop Protect</SelectItem>
                    <SelectItem value="capsman">CAPsMAN</SelectItem>
                    <SelectItem value="romon">RoMON</SelectItem>
                    <SelectItem value="homeplug-av">HomePlug AV</SelectItem>
                    <SelectItem value="ipx">IPX</SelectItem>
                    <SelectItem value="packing-simple">Packing Simple</SelectItem>
                    <SelectItem value="packing-compr">Packing Compr</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <Button
              onClick={runQuickCapture}
              disabled={quickCaptureRunning}
              size="lg"
              className="bg-foreground text-background hover:bg-foreground/90 h-9 px-6"
            >
              {quickCaptureRunning ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Capturing ({quickDuration}s)
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Start
                </>
              )}
            </Button>
          </div>

          {/* Packet Table */}
          <div className="flex-1 min-h-0 overflow-hidden">
            {quickCaptureRunning ? (
              <div className="flex flex-col items-center justify-center gap-4 h-full text-muted-foreground">
                <div className="p-4 rounded-full bg-secondary">
                  <Loader2 className="h-8 w-8 animate-spin" />
                </div>
                <div className="text-center">
                  <p className="text-lg font-medium text-foreground">Capturing packets...</p>
                  <p className="text-sm">Duration: {quickDuration} seconds</p>
                </div>
              </div>
            ) : quickCaptureError ? (
              <div className="flex items-center justify-center h-full p-6">
                <div className="text-center">
                  <div className="p-4 rounded-full bg-destructive/10 inline-block mb-4">
                    <X className="h-8 w-8 text-destructive" />
                  </div>
                  <p className="text-destructive font-medium">Capture Failed</p>
                  <p className="text-sm text-muted-foreground mt-1">{quickCaptureError}</p>
                </div>
              </div>
            ) : quickCapturePackets.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                <div className="p-4 rounded-full bg-secondary mb-4">
                  <Search className="h-8 w-8" />
                </div>
                <p className="text-lg font-medium text-foreground">Ready to capture</p>
                <p className="text-sm mt-1">Set your filters and click Start to begin packet capture</p>
                <code className="mt-4 px-3 py-1.5 bg-secondary rounded text-xs">/tool sniffer/quick</code>
              </div>
            ) : (
              <div className="h-full overflow-auto">
                <table className="w-full text-sm">
                  <thead className="bg-secondary sticky top-0 z-10">
                    <tr className="text-muted-foreground text-xs">
                      <th className="px-4 py-3 text-left font-medium w-20">#</th>
                      <th className="px-4 py-3 text-left font-medium w-24">Time</th>
                      <th className="px-4 py-3 text-left font-medium">Interface</th>
                      <th className="px-4 py-3 text-left font-medium w-16">Dir</th>
                      <th className="px-4 py-3 text-left font-medium">Source</th>
                      <th className="px-4 py-3 text-left font-medium">Destination</th>
                      <th className="px-4 py-3 text-left font-medium">Protocol</th>
                      <th className="px-4 py-3 text-right font-medium w-20">Size</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-xs">
                    {quickCapturePackets.map((pkt, idx) => (
                      <tr key={idx} className="border-t border-border hover:bg-secondary/50 transition-colors">
                        <td className="px-4 py-2.5 text-muted-foreground">{idx + 1}</td>
                        <td className="px-4 py-2.5 text-muted-foreground">{pkt.time || "-"}</td>
                        <td className="px-4 py-2.5 text-foreground">{pkt.interface || "-"}</td>
                        <td className="px-4 py-2.5">
                          <span className={`inline-flex items-center justify-center w-8 py-0.5 rounded text-[10px] font-bold ${
                            pkt.direction === "<-" || pkt.dir === "<-"
                              ? "bg-green-500/15 text-green-500"
                              : pkt.direction === "->" || pkt.dir === "->"
                              ? "bg-blue-500/15 text-blue-500"
                              : "bg-secondary text-muted-foreground"
                          }`}>
                            {pkt.direction === "<-" || pkt.dir === "<-" ? "RX" : pkt.direction === "->" || pkt.dir === "->" ? "TX" : "-"}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-foreground">
                          {pkt.src_address || pkt.src_mac || "-"}
                        </td>
                        <td className="px-4 py-2.5 text-foreground">
                          {pkt.dst_address || pkt.dst_mac || "-"}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="text-foreground">{pkt.ip_protocol || pkt.protocol || "-"}</span>
                          {pkt.vlan && (
                            <span className="ml-2 px-1.5 py-0.5 rounded bg-secondary text-[10px] text-muted-foreground">
                              VLAN {pkt.vlan}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right text-muted-foreground">{pkt.size || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
