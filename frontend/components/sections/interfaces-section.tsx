"use client"

import { useEffect, useState, useCallback, Fragment, useMemo } from "react"
import { ChevronsUpDown, Network, Wifi, Loader2, RefreshCw, Activity, ChevronDown, Search, X, Check, MessageSquare } from "lucide-react"
import { api } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { InterfaceTrafficInline } from "@/components/interface-traffic-inline"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface InterfaceData {
  ".id"?: string
  id?: string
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
  last_link_down_time?: string
  link_downs?: string
  // Enriched from bridge port data
  bridge?: string
  pvid?: string
  frame_types?: string
  bridgePortId?: string  // The .id of the bridge port for API calls
}

interface BridgePortData {
  ".id"?: string
  id?: string
  interface?: string
  bridge?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  hw?: string
}

interface BridgeVlanData {
  ".id"?: string
  id?: string
  bridge?: string
  vlan_ids?: string
  tagged?: string
  untagged?: string
  disabled?: string
}

interface VlanInterfaceData {
  "vlan-id"?: string
  vlan_id?: string  // Fallback in case API normalizes
  name?: string
  comment?: string
}

interface VlanOption {
  vlanId: string
  comment?: string
}

interface InterfacesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function InterfacesSection({ deviceId, refreshKey }: InterfacesSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices, canWrite } = useAuth()
  const canEditPvid = canManageDevices || canWrite("bridge-ports:write")
  const canEditInterfaces = canManageDevices || canWrite("interfaces:write")

  const [interfaces, setInterfaces] = useState<InterfaceData[]>([])
  const [bridgeVlans, setBridgeVlans] = useState<BridgeVlanData[]>([])
  const [vlanInterfaces, setVlanInterfaces] = useState<VlanInterfaceData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expandedInterfaces, setExpandedInterfaces] = useState<Set<string>>(new Set())
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<string>("all")
  const [filterStatus, setFilterStatus] = useState<string>("all")
  const [pvidUpdating, setPvidUpdating] = useState<string | null>(null)  // Track which interface PVID is being updated
  const [commentEditing, setCommentEditing] = useState<string | null>(null)
  const [commentValue, setCommentValue] = useState("")
  const [commentSaving, setCommentSaving] = useState(false)

  // Filter interfaces based on search query and dropdown filters
  const filteredInterfaces = useMemo(() => interfaces.filter(iface => {
    if (filterType !== "all") {
      const name = (iface.name || "").toLowerCase()
      const t = (iface.type || "").toLowerCase()
      if (filterType === "ether" && !name.startsWith("ether")) return false
      if (filterType === "sfp" && !name.startsWith("sfp")) return false
      if (filterType === "vlan" && t !== "vlan") return false
      if (filterType === "bridge" && t !== "bridge") return false
      if (filterType === "wlan" && t !== "wlan" && t !== "wireless") return false
    }
    if (filterStatus !== "all") {
      if (filterStatus === "up" && !isRunning(iface)) return false
      if (filterStatus === "down" && (isRunning(iface) || isDisabled(iface))) return false
      if (filterStatus === "disabled" && !isDisabled(iface)) return false
    }
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      iface.name?.toLowerCase().includes(query) ||
      iface.default_name?.toLowerCase().includes(query) ||
      iface.type?.toLowerCase().includes(query) ||
      iface.mac_address?.toLowerCase().includes(query) ||
      iface.comment?.toLowerCase().includes(query) ||
      iface.bridge?.toLowerCase().includes(query) ||
      iface.pvid?.toLowerCase().includes(query)
    )
  }), [interfaces, filterType, filterStatus, searchQuery])

  const fetchInterfaces = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      // Fetch interfaces, bridge ports, bridge VLANs, and VLAN interfaces in parallel
      const [interfacesResult, bridgePortsResult, bridgeVlansResult, vlanInterfacesResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/print detail"),
        api.executeCommand(deviceId, "/interface/bridge/port/print detail"),
        api.executeCommand(deviceId, "/interface/bridge/vlan/print detail"),
        api.executeCommand(deviceId, "/interface/vlan/print detail")
      ])

      if (interfacesResult.success && interfacesResult.data) {
        const interfacesData = interfacesResult.data as InterfaceData[]

        // Create a map of interface name -> bridge port data
        const bridgePortMap = new Map<string, BridgePortData>()
        if (bridgePortsResult.success && bridgePortsResult.data) {
          const bridgePorts = bridgePortsResult.data as BridgePortData[]
          bridgePorts.forEach(port => {
            if (port.interface) {
              bridgePortMap.set(port.interface, port)
            }
          })
        }

        // Store bridge VLANs for dropdown options
        if (bridgeVlansResult.success && bridgeVlansResult.data) {
          setBridgeVlans(bridgeVlansResult.data as BridgeVlanData[])
        }

        // Store VLAN interfaces for comments
        if (vlanInterfacesResult.success && vlanInterfacesResult.data) {
          setVlanInterfaces(vlanInterfacesResult.data as VlanInterfaceData[])
        }

        // Enrich interface data with bridge port info
        const enrichedInterfaces = interfacesData.map(iface => {
          const bridgePort = iface.name ? bridgePortMap.get(iface.name) : undefined
          if (bridgePort) {
            return {
              ...iface,
              bridge: bridgePort.bridge,
              pvid: bridgePort.pvid,
              frame_types: bridgePort.frame_types,
              bridgePortId: bridgePort[".id"] || bridgePort.id
            }
          }
          return iface
        })

        setInterfaces(enrichedInterfaces)
      } else {
        setError(interfacesResult.error || "Failed to fetch interfaces")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch interfaces")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 10000,
    enabled: pvidUpdating === null,
    onRefresh: () => fetchInterfaces(false),
  })

  useEffect(() => {
    fetchInterfaces(true)
  }, [fetchInterfaces])

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchInterfaces(false)
    }
  }, [refreshKey, fetchInterfaces])

  const getInterfaceIcon = (type?: string) => {
    if (type === "wlan" || type === "wireless") {
      return <Wifi className="h-4 w-4 text-foreground" />
    }
    return <Network className="h-4 w-4 text-muted-foreground" />
  }

  const isRunning = (iface: InterfaceData) => iface.running === "true" || iface.running === true
  const isDisabled = (iface: InterfaceData) => iface.disabled === "true" || iface.disabled === true

  const toggleTrafficChart = (interfaceName: string) => {
    setExpandedInterfaces(prev => {
      const newSet = new Set(prev)
      if (newSet.has(interfaceName)) {
        newSet.delete(interfaceName)
      } else {
        newSet.add(interfaceName)
      }
      return newSet
    })
  }

  // Get available VLAN options for a specific bridge (with comments from VLAN interfaces)
  const getAvailableVlans = (bridgeName: string | undefined): VlanOption[] => {
    if (!bridgeName) return []

    // Create a map of VLAN ID -> comment from /interface/vlan
    // RouterOS uses "vlan-id" (hyphenated), check both formats
    const vlanCommentMap = new Map<string, string>()
    vlanInterfaces.forEach(v => {
      const vlanId = v["vlan-id"] || v.vlan_id
      if (vlanId && v.comment) {
        vlanCommentMap.set(vlanId, v.comment)
      }
    })

    const vlanMap = new Map<string, VlanOption>()

    bridgeVlans
      .filter(v => v.bridge === bridgeName && v.disabled !== "true")
      .forEach(v => {
        // vlan_ids can be a single ID or comma-separated list
        const ids = v.vlan_ids?.split(",").map(id => id.trim()).filter(Boolean) || []
        ids.forEach(vlanId => {
          // Only add if not already in map
          if (!vlanMap.has(vlanId)) {
            vlanMap.set(vlanId, {
              vlanId,
              // Get comment from VLAN interface if available
              comment: vlanCommentMap.get(vlanId)
            })
          }
        })
      })

    // Return sorted by VLAN ID
    return Array.from(vlanMap.values()).sort((a, b) => parseInt(a.vlanId) - parseInt(b.vlanId))
  }

  // Parse comma-separated interface list into array
  const parseInterfaceList = (interfaces: string | undefined): string[] => {
    if (!interfaces) return []
    return interfaces.split(",").map(i => i.trim()).filter(Boolean)
  }

  // Find a bridge VLAN entry matching a specific VLAN ID (handles comma-separated vlan_ids like "10,20,30")
  const findBridgeVlanEntry = (bridgeName: string, vlanId: string): BridgeVlanData | undefined => {
    return bridgeVlans.find(v => {
      if (v.bridge !== bridgeName) return false
      const ids = v.vlan_ids?.split(",").map(id => id.trim()) || []
      return ids.includes(vlanId)
    })
  }

  // Check if an interface has staged changes and return the status
  const getInterfaceStagedStatus = (iface: InterfaceData): "pending" | "approved" | null => {
    if (!staging?.allStagedChanges?.length) return null

    const matchingChanges = staging.allStagedChanges.filter(change => {
      // Match by bridge port resource_item_id
      if (change.resource === "/interface/bridge/port" && change.resource_item_id === iface.bridgePortId) {
        return true
      }
      // Match bridge vlan changes by description containing interface name
      if (change.resource === "/interface/bridge/vlan" && iface.name && change.description?.includes(iface.name)) {
        return true
      }
      // Match interface comment changes by resource_item_id
      const ifaceId = iface[".id"] || iface.id
      if (change.resource === "/interface" && ifaceId && change.resource_item_id === ifaceId) {
        return true
      }
      return false
    })

    if (matchingChanges.length === 0) return null

    // If any are pending, show pending; otherwise approved
    if (matchingChanges.some(c => c.status === "pending")) return "pending"
    if (matchingChanges.some(c => c.status === "approved")) return "approved"
    return null
  }

  // Handle comment save for an interface
  const handleCommentSave = async (iface: InterfaceData) => {
    const ifaceId = iface[".id"] || iface.id
    if (!ifaceId || !iface.name) return

    const newComment = commentValue.trim()
    const oldComment = iface.comment || ""
    if (newComment === oldComment) {
      setCommentEditing(null)
      return
    }

    setCommentSaving(true)
    try {
      if (stagingEnabled && staging) {
        const result = await staging.stageChange(
          {
            resource: "/interface",
            action: "set",
            resource_item_id: ifaceId,
            data: { comment: newComment },
          },
          newComment
            ? `Set comment on ${iface.name} to "${newComment}"`
            : `Remove comment from ${iface.name}`
        )
        if (result) {
          toast({
            title: "Change Staged",
            description: newComment
              ? `Comment change on ${iface.name} queued for review`
              : `Comment removal on ${iface.name} queued for review`,
          })
        } else {
          toast({ variant: "destructive", description: "Failed to stage comment change" })
        }
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface",
          action: "set",
          id: ifaceId,
          data: { comment: newComment },
        })
        if (result.success) {
          toast({
            description: newComment
              ? `Comment updated on ${iface.name}`
              : `Comment removed from ${iface.name}`,
          })
          fetchInterfaces(false)
        } else {
          toast({ variant: "destructive", description: result.error || "Failed to update comment" })
        }
      }
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Failed to update comment",
      })
    } finally {
      setCommentSaving(false)
      setCommentEditing(null)
    }
  }

  // Handle PVID change for an interface
  const handlePvidChange = async (iface: InterfaceData, newVlanId: string) => {
    if (!iface.name || !iface.bridgePortId || !iface.bridge) return

    const oldPvid = iface.pvid || "1"
    if (oldPvid === newVlanId) return  // No change needed

    setPvidUpdating(iface.name)

    try {
      if (stagingEnabled && staging) {
        // Stage all changes for review
        let stagedCount = 0

        // Stage 1: Update PVID on the bridge port
        const portStageResult = await staging.stageChange(
          {
            resource: "/interface/bridge/port",
            action: "set",
            resource_item_id: iface.bridgePortId,
            data: { pvid: newVlanId },
          },
          `Set PVID to ${newVlanId} on ${iface.name}`
        )
        if (portStageResult) stagedCount++

        // Stage 2: Add interface to new VLAN's untagged list
        const newVlanEntry = findBridgeVlanEntry(iface.bridge!, newVlanId)

        if (newVlanEntry) {
          const newVlanId_entry = newVlanEntry[".id"] || newVlanEntry.id
          const currentUntagged = parseInterfaceList(newVlanEntry.untagged)

          if (!currentUntagged.includes(iface.name) && newVlanId_entry) {
            const updatedUntagged = [...currentUntagged, iface.name].join(",")
            const addResult = await staging.stageChange(
              {
                resource: "/interface/bridge/vlan",
                action: "set",
                resource_item_id: newVlanId_entry,
                data: { untagged: updatedUntagged },
              },
              `Add ${iface.name} to VLAN ${newVlanId} untagged list`
            )
            if (addResult) stagedCount++
          }
        } else {
          toast({
            variant: "destructive",
            description: `No bridge VLAN entry found for VLAN ${newVlanId} on ${iface.bridge}`,
          })
        }

        // Stage 3: Remove interface from old VLAN's untagged list
        if (oldPvid !== newVlanId) {
          const oldVlanEntry = findBridgeVlanEntry(iface.bridge!, oldPvid)

          if (oldVlanEntry) {
            const oldVlanId_entry = oldVlanEntry[".id"] || oldVlanEntry.id
            const currentUntagged = parseInterfaceList(oldVlanEntry.untagged)

            if (currentUntagged.includes(iface.name) && oldVlanId_entry) {
              const updatedUntagged = currentUntagged.filter(i => i !== iface.name).join(",")
              const removeResult = await staging.stageChange(
                {
                  resource: "/interface/bridge/vlan",
                  action: "set",
                  resource_item_id: oldVlanId_entry,
                  data: { untagged: updatedUntagged || "" },
                },
                `Remove ${iface.name} from VLAN ${oldPvid} untagged list`
              )
              if (removeResult) stagedCount++
            }
          }
        }

        if (stagedCount > 0) {
          toast({
            title: "Changes Staged",
            description: `${stagedCount} change(s) queued for review to set PVID ${newVlanId} on ${iface.name}`,
          })
        } else {
          toast({
            variant: "destructive",
            description: "Failed to stage PVID changes",
          })
        }
      } else {
        // Execute directly without staging
        // Step 1: Update PVID on the bridge port
        const portResult = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/port",
          action: "set",
          id: iface.bridgePortId,
          data: { pvid: newVlanId }
        })

        if (!portResult.success) {
          toast({ variant: "destructive", description: portResult.error || "Failed to update PVID" })
          setPvidUpdating(null)
          return
        }

        // Steps 2 & 3: Update bridge VLAN table (with error collection)
        const warnings: string[] = []

        // Step 2: Add interface to new VLAN's untagged list
        const newVlanEntry = findBridgeVlanEntry(iface.bridge!, newVlanId)

        if (newVlanEntry) {
          try {
            const newVlanId_entry = newVlanEntry[".id"] || newVlanEntry.id
            const currentUntagged = parseInterfaceList(newVlanEntry.untagged)

            if (!currentUntagged.includes(iface.name)) {
              const updatedUntagged = [...currentUntagged, iface.name].join(",")
              const result = await api.resourceAction(deviceId, {
                resource: "/interface/bridge/vlan",
                action: "set",
                id: newVlanId_entry,
                data: { untagged: updatedUntagged }
              })
              if (!result.success) warnings.push(`Failed to add ${iface.name} to VLAN ${newVlanId} untagged list`)
            }
          } catch {
            warnings.push(`Failed to update VLAN ${newVlanId} untagged list`)
          }
        } else {
          warnings.push(`No bridge VLAN entry found for VLAN ${newVlanId}`)
        }

        // Step 3: Remove interface from old VLAN's untagged list (if different)
        if (oldPvid !== newVlanId) {
          const oldVlanEntry = findBridgeVlanEntry(iface.bridge!, oldPvid)

          if (oldVlanEntry) {
            try {
              const oldVlanId_entry = oldVlanEntry[".id"] || oldVlanEntry.id
              const currentUntagged = parseInterfaceList(oldVlanEntry.untagged)

              if (currentUntagged.includes(iface.name)) {
                const updatedUntagged = currentUntagged.filter(i => i !== iface.name).join(",")
                const result = await api.resourceAction(deviceId, {
                  resource: "/interface/bridge/vlan",
                  action: "set",
                  id: oldVlanId_entry,
                  data: { untagged: updatedUntagged || "" }
                })
                if (!result.success) warnings.push(`Failed to remove ${iface.name} from VLAN ${oldPvid} untagged list`)
              }
            } catch {
              warnings.push(`Failed to update VLAN ${oldPvid} untagged list`)
            }
          }
        }

        if (warnings.length > 0) {
          toast({
            variant: "destructive",
            title: "PVID changed with warnings",
            description: warnings.join("; "),
          })
        } else {
          toast({ description: `PVID changed to ${newVlanId} for ${iface.name}` })
        }

        // Refresh data to show updated state
        fetchInterfaces(false)
      }
    } catch (err) {
      toast({
        variant: "destructive",
        description: err instanceof Error ? err.message : "Failed to change PVID"
      })
    } finally {
      setPvidUpdating(null)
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
        <Button variant="outline" size="sm" onClick={() => fetchInterfaces(true)}>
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
          Interfaces ({filteredInterfaces.length}{searchQuery && ` of ${interfaces.length}`})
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
            <SelectItem value="ether">Ether</SelectItem>
            <SelectItem value="vlan">VLAN</SelectItem>
            <SelectItem value="bridge">Bridge</SelectItem>
            <SelectItem value="sfp">SFP</SelectItem>
            <SelectItem value="wlan">Wireless</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger size="sm" className="w-auto min-w-[100px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="up">Up</SelectItem>
            <SelectItem value="down">Down</SelectItem>
            <SelectItem value="disabled">Disabled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filteredInterfaces.length === 0 && searchQuery ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <p>No interfaces match "{searchQuery}"</p>
        </div>
      ) : (
      <div className="bg-card rounded-lg overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">
                <div className="flex items-center gap-1 cursor-pointer hover:text-foreground">
                  Name
                  <ChevronsUpDown className="h-4 w-4" />
                </div>
              </th>
              <th className="p-4 text-left font-medium">Type</th>
              <th className="p-4 text-left font-medium">Status</th>
              <th className="p-4 text-left font-medium">Bridge</th>
              <th className="p-4 text-left font-medium">PVID</th>
              <th className="p-4 text-left font-medium">MAC Address</th>
              <th className="p-4 text-left font-medium">MTU</th>
              <th className="p-4 text-left font-medium">Link Downs</th>
              <th className="p-4 text-left font-medium w-20">Traffic</th>
            </tr>
          </thead>
          <tbody>
            {filteredInterfaces.map((iface, idx) => {
              const isExpanded = iface.name ? expandedInterfaces.has(iface.name) : false
              const canExpand = iface.name && isRunning(iface)
              const stagedStatus = getInterfaceStagedStatus(iface)

              return (
                <Fragment key={iface.name || idx}>
                  <tr
                    className={`border-b border-border hover:bg-secondary transition-colors ${
                      isDisabled(iface) ? "opacity-50" : ""
                    } ${isExpanded ? "bg-secondary/50" : ""} ${
                      stagedStatus === "pending" ? "border-l-2 border-l-yellow-500/60" :
                      stagedStatus === "approved" ? "border-l-2 border-l-green-500/60" : ""
                    }`}
                  >
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getInterfaceIcon(iface.type)}
                        <div className="flex flex-col">
                          <span className="font-medium text-foreground">{iface.name || "-"}</span>
                          {canEditInterfaces && (iface[".id"] || iface.id) ? (
                            <Popover
                              open={commentEditing === iface.name}
                              onOpenChange={(open) => {
                                if (open) {
                                  setCommentEditing(iface.name || null)
                                  setCommentValue(iface.comment || "")
                                } else {
                                  setCommentEditing(null)
                                }
                              }}
                            >
                              <PopoverTrigger asChild>
                                <button className="text-left group flex items-center gap-1">
                                  {iface.comment ? (
                                    <span className="text-xs text-muted-foreground group-hover:text-foreground transition-colors">
                                      {iface.comment}
                                    </span>
                                  ) : (
                                    <span className="text-xs text-muted-foreground/50 group-hover:text-muted-foreground transition-colors flex items-center gap-1">
                                      <MessageSquare className="h-3 w-3" />
                                      Add comment
                                    </span>
                                  )}
                                </button>
                              </PopoverTrigger>
                              <PopoverContent className="w-72 p-3" align="start">
                                <div className="flex flex-col gap-2">
                                  <label className="text-xs font-medium text-foreground">Comment</label>
                                  <Input
                                    value={commentValue}
                                    onChange={(e) => setCommentValue(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter" && !commentSaving) {
                                        handleCommentSave(iface)
                                      }
                                    }}
                                    placeholder="Enter comment..."
                                    className="text-sm"
                                    autoFocus
                                    disabled={commentSaving}
                                  />
                                  <Button
                                    size="sm"
                                    onClick={() => handleCommentSave(iface)}
                                    disabled={commentSaving}
                                    className="self-end"
                                  >
                                    {commentSaving && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                                    Save
                                  </Button>
                                </div>
                              </PopoverContent>
                            </Popover>
                          ) : iface.comment ? (
                            <span className="text-xs text-muted-foreground">{iface.comment}</span>
                          ) : null}
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground capitalize">{iface.type || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(iface)
                            ? "bg-secondary text-muted-foreground"
                            : isRunning(iface)
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {isDisabled(iface) ? "disabled" : isRunning(iface) ? "up" : "down"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.bridge || "-"}</span>
                    </td>
                    <td className="p-4">
                      {iface.bridge && iface.bridgePortId ? (
                        canEditPvid ? (
                          (() => {
                            const availableVlans = getAvailableVlans(iface.bridge)
                            const isUpdating = pvidUpdating === iface.name

                            return (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild disabled={isUpdating || availableVlans.length === 0}>
                                  <button
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground hover:bg-secondary/80 transition-colors ${
                                      isUpdating ? "opacity-50 cursor-wait" : "cursor-pointer"
                                    } ${availableVlans.length === 0 ? "cursor-not-allowed" : ""}`}
                                  >
                                    {isUpdating ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : null}
                                    {iface.pvid || "1"}
                                    {stagedStatus && (
                                      <span
                                        className={`inline-block w-1.5 h-1.5 rounded-full ${
                                          stagedStatus === "pending" ? "bg-yellow-500/70" : "bg-green-500/70"
                                        }`}
                                        title={stagedStatus === "pending" ? "Pending staged change" : "Approved staged change"}
                                      />
                                    )}
                                    {availableVlans.length > 0 && !isUpdating && (
                                      <ChevronDown className="h-3 w-3 opacity-50" />
                                    )}
                                  </button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="start" className="max-h-64 overflow-y-auto min-w-[200px]">
                                  {availableVlans.map(vlan => (
                                    <DropdownMenuItem
                                      key={vlan.vlanId}
                                      onClick={() => handlePvidChange(iface, vlan.vlanId)}
                                      className="flex items-center justify-between gap-3"
                                    >
                                      <div className="flex flex-col">
                                        <span>VLAN {vlan.vlanId}</span>
                                        {vlan.comment && (
                                          <span className="text-xs text-muted-foreground">{vlan.comment}</span>
                                        )}
                                      </div>
                                      {(iface.pvid || "1") === vlan.vlanId && (
                                        <Check className="h-3 w-3 text-foreground flex-shrink-0" />
                                      )}
                                    </DropdownMenuItem>
                                  ))}
                                  {availableVlans.length === 0 && (
                                    <DropdownMenuItem disabled>
                                      <span className="text-muted-foreground">No VLANs configured</span>
                                    </DropdownMenuItem>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )
                          })()
                        ) : (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            {iface.pvid || "1"}
                          </span>
                        )
                      ) : iface.pvid ? (
                        <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {iface.pvid}
                        </span>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </td>
                    <td className="p-4">
                      <code className="text-sm text-muted-foreground">{iface.mac_address || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.actual_mtu || iface.mtu || "-"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{iface.link_downs || "0"}</span>
                    </td>
                    <td className="p-4">
                      {canExpand && (
                        <button
                          onClick={() => toggleTrafficChart(iface.name!)}
                          className={`p-1.5 rounded-md transition-colors ${
                            isExpanded
                              ? "text-foreground bg-secondary"
                              : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                          }`}
                          title={isExpanded ? "Hide traffic" : "View traffic"}
                        >
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <Activity className="h-4 w-4" />
                          )}
                        </button>
                      )}
                    </td>
                  </tr>
                  {/* Expanded traffic chart row */}
                  {isExpanded && iface.name && (
                    <tr>
                      <td colSpan={9} className="p-0">
                        <InterfaceTrafficInline
                          deviceId={deviceId}
                          interfaceName={iface.name}
                        />
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
      )}
    </div>
  )
}
