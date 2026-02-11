"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import Link from "next/link"
import { Loader2, RefreshCw, Layers, Search, X, Plus, Pencil, Trash2, Power, PowerOff, MoreHorizontal, GitBranch } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { DeleteResourceDialog } from "@/components/dialogs/delete-resource-dialog"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"
import { MacAddress } from "@/components/mac-address"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface BridgeData {
  id?: string
  ".id"?: string
  _index?: string
  name?: string
  mtu?: string
  actual_mtu?: string
  l2mtu?: string
  mac_address?: string
  arp?: string
  protocol_mode?: string
  fast_forward?: string
  igmp_snooping?: string
  auto_mac?: string
  ageing_time?: string
  admin_mac?: string
  running?: string
  disabled?: string
}

interface BridgePortData {
  id?: string
  ".id"?: string
  _index?: string
  interface?: string
  bridge?: string
  priority?: string
  path_cost?: string
  internal_path_cost?: string
  horizon?: string
  edge?: string
  point_to_point?: string
  hw?: string
  auto_isolate?: string
  learn?: string
  unknown_unicast_flood?: string
  unknown_multicast_flood?: string
  broadcast_flood?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  tag_stacking?: string
  bpdu_guard?: string
  trusted?: string
  multicast_router?: string
  fast_leave?: string
  inactive?: string
  disabled?: string
  comment?: string
}

interface BridgeSectionProps {
  deviceId: number
  refreshKey?: number
}

type TabType = "bridges" | "ports"

export function BridgeSection({ deviceId, refreshKey }: BridgeSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()

  const [bridges, setBridges] = useState<BridgeData[]>([])
  const [ports, setPorts] = useState<BridgePortData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<TabType>("bridges")
  const [searchQuery, setSearchQuery] = useState("")

  // Dialog state (only for delete)
  const [deletingPort, setDeletingPort] = useState<BridgePortData | null>(null)
  const [deletingBridge, setDeletingBridge] = useState<BridgeData | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Bulk selection state for ports
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  // Bulk selection state for bridges
  const [selectedBridgeIds, setSelectedBridgeIds] = useState<Set<string>>(new Set())
  const [bulkActionLoading, setBulkActionLoading] = useState(false)

  // Filter based on search query
  const filteredBridges = useMemo(() => bridges.filter(bridge => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      bridge.name?.toLowerCase().includes(query) ||
      bridge.mac_address?.toLowerCase().includes(query) ||
      bridge.protocol_mode?.toLowerCase().includes(query)
    )
  }), [bridges, searchQuery])

  const filteredPorts = useMemo(() => ports.filter(port => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      port.interface?.toLowerCase().includes(query) ||
      port.bridge?.toLowerCase().includes(query) ||
      port.pvid?.toLowerCase().includes(query) ||
      port.comment?.toLowerCase().includes(query)
    )
  }), [ports, searchQuery])

  const fetchData = useCallback(async (tab: TabType = activeTab, showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      if (tab === "bridges") {
        const result = await api.executeCommand(deviceId, "/interface/bridge/print detail")
        if (result.success && result.data) {
          setBridges(result.data as BridgeData[])
        } else {
          setError(result.error || "Failed to fetch bridges")
        }
      } else {
        const [portsResult, bridgesResult] = await Promise.all([
          api.executeCommand(deviceId, "/interface/bridge/port/print detail"),
          api.executeCommand(deviceId, "/interface/bridge/print")
        ])

        if (portsResult.success && portsResult.data) {
          setPorts(portsResult.data as BridgePortData[])
          setSelectedIds(new Set())
        } else {
          setError(portsResult.error || "Failed to fetch bridge ports")
        }

        if (bridgesResult.success && bridgesResult.data) {
          setBridges(bridgesResult.data as BridgeData[])
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge data")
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

  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(activeTab, false)
    }
  }, [refreshKey, fetchData, activeTab])

  const isRunning = (bridge: BridgeData) => bridge.running === "true"
  const isDisabled = (item: BridgeData | BridgePortData) => item.disabled === "true"

  const getPortId = (port: BridgePortData | null): string => {
    if (!port) return ""
    return port.id || port[".id"] || ""
  }

  const getBridgeId = (bridge: BridgeData | null): string => {
    if (!bridge) return ""
    return bridge.id || bridge[".id"] || ""
  }

  // Selection handlers
  const toggleSelectAll = () => {
    if (selectedIds.size === filteredPorts.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredPorts.map(p => getPortId(p)).filter(Boolean)))
    }
  }

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedIds(newSelected)
  }

  // Bridge selection handlers
  const toggleSelectAllBridges = () => {
    if (selectedBridgeIds.size === filteredBridges.length) {
      setSelectedBridgeIds(new Set())
    } else {
      setSelectedBridgeIds(new Set(filteredBridges.map(b => getBridgeId(b)).filter(Boolean)))
    }
  }

  const toggleSelectBridge = (id: string) => {
    const newSelected = new Set(selectedBridgeIds)
    if (newSelected.has(id)) {
      newSelected.delete(id)
    } else {
      newSelected.add(id)
    }
    setSelectedBridgeIds(newSelected)
  }

  const handleTogglePortDisabled = async (port: BridgePortData) => {
    const portId = getPortId(port)
    if (!portId) return

    setActionLoading(portId)
    try {
      const action = isDisabled(port) ? "enable" : "disable"

      if (stagingEnabled && staging) {
        const result = await staging.stageChange(
          {
            resource: "/interface/bridge/port",
            action,
            resource_item_id: portId,
          },
          `${action === "enable" ? "Enable" : "Disable"} port ${port.interface}`
        )

        if (result) {
          toast({
            title: "Change Staged",
            description: `${action === "enable" ? "Enable" : "Disable"} ${port.interface} has been queued for review.`,
          })
        } else {
          toast({
            title: "Staging Failed",
            description: `Failed to stage ${action} operation`,
            variant: "destructive",
          })
        }
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/port",
          action,
          id: portId,
        })

        if (result.success) {
          toast({
            title: `Port ${action === "enable" ? "Enabled" : "Disabled"}`,
            description: `${port.interface} has been ${action}d.`,
          })
          fetchData("ports", false)
        } else {
          toast({
            title: "Operation Failed",
            description: result.error || `Failed to ${action} port`,
            variant: "destructive",
          })
        }
      }
    } catch (err) {
      toast({
        title: "Operation Failed",
        description: err instanceof Error ? err.message : "Failed to toggle port status",
        variant: "destructive",
      })
    } finally {
      setActionLoading(null)
    }
  }

  const handleToggleBridgeDisabled = async (bridge: BridgeData) => {
    const bridgeId = getBridgeId(bridge)
    if (!bridgeId) return

    setActionLoading(bridgeId)
    try {
      const action = isDisabled(bridge) ? "enable" : "disable"

      if (stagingEnabled && staging) {
        const result = await staging.stageChange(
          {
            resource: "/interface/bridge",
            action,
            resource_item_id: bridgeId,
          },
          `${action === "enable" ? "Enable" : "Disable"} bridge ${bridge.name}`
        )

        if (result) {
          toast({
            title: "Change Staged",
            description: `${action === "enable" ? "Enable" : "Disable"} ${bridge.name} has been queued for review.`,
          })
        } else {
          toast({
            title: "Staging Failed",
            description: `Failed to stage ${action} operation`,
            variant: "destructive",
          })
        }
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge",
          action,
          id: bridgeId,
        })

        if (result.success) {
          toast({
            title: `Bridge ${action === "enable" ? "Enabled" : "Disabled"}`,
            description: `${bridge.name} has been ${action}d.`,
          })
          fetchData("bridges", false)
        } else {
          toast({
            title: "Operation Failed",
            description: result.error || `Failed to ${action} bridge`,
            variant: "destructive",
          })
        }
      }
    } catch (err) {
      toast({
        title: "Operation Failed",
        description: err instanceof Error ? err.message : "Failed to toggle bridge status",
        variant: "destructive",
      })
    } finally {
      setActionLoading(null)
    }
  }

  // Bulk actions
  const handleBulkAction = async (action: "enable" | "disable" | "delete") => {
    if (selectedIds.size === 0) return

    setBulkActionLoading(true)
    const ids = Array.from(selectedIds)
    let successCount = 0
    let failCount = 0

    if (stagingEnabled && staging) {
      for (const id of ids) {
        const port = ports.find(p => getPortId(p) === id)
        try {
          const result = await staging.stageChange(
            {
              resource: "/interface/bridge/port",
              action: action === "delete" ? "remove" : action,
              resource_item_id: id,
            },
            `${action === "delete" ? "Delete" : action === "enable" ? "Enable" : "Disable"} port ${port?.interface || id}`
          )
          if (result) {
            successCount++
          } else {
            failCount++
          }
        } catch {
          failCount++
        }
      }

      setBulkActionLoading(false)
      setSelectedIds(new Set())

      if (failCount === 0) {
        toast({
          title: "Changes Staged",
          description: `${successCount} port ${action === "delete" ? "deletion" : action}${successCount > 1 ? "s" : ""} queued for review.`,
        })
      } else {
        toast({
          title: "Staging Partially Completed",
          description: `${successCount} staged, ${failCount} failed.`,
          variant: "destructive",
        })
      }
    } else {
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/bridge/port",
            action: action === "delete" ? "remove" : action,
            id,
          })
          if (result.success) {
            successCount++
          } else {
            failCount++
          }
        } catch {
          failCount++
        }
      }

      setBulkActionLoading(false)
      setSelectedIds(new Set())
      fetchData("ports", false)

      if (failCount === 0) {
        toast({
          title: "Bulk Action Completed",
          description: `Successfully ${action === "delete" ? "deleted" : action + "d"} ${successCount} port${successCount > 1 ? "s" : ""}.`,
        })
      } else {
        toast({
          title: "Bulk Action Partially Completed",
          description: `${successCount} succeeded, ${failCount} failed.`,
          variant: "destructive",
        })
      }
    }
  }

  // Bulk actions for bridges
  const handleBulkBridgeAction = async (action: "enable" | "disable" | "delete") => {
    if (selectedBridgeIds.size === 0) return

    setBulkActionLoading(true)
    const ids = Array.from(selectedBridgeIds)
    let successCount = 0
    let failCount = 0

    if (stagingEnabled && staging) {
      for (const id of ids) {
        const bridge = bridges.find(b => getBridgeId(b) === id)
        try {
          const result = await staging.stageChange(
            {
              resource: "/interface/bridge",
              action: action === "delete" ? "remove" : action,
              resource_item_id: id,
            },
            `${action === "delete" ? "Delete" : action === "enable" ? "Enable" : "Disable"} bridge ${bridge?.name || id}`
          )
          if (result) {
            successCount++
          } else {
            failCount++
          }
        } catch {
          failCount++
        }
      }

      setBulkActionLoading(false)
      setSelectedBridgeIds(new Set())

      if (failCount === 0) {
        toast({
          title: "Changes Staged",
          description: `${successCount} bridge ${action === "delete" ? "deletion" : action}${successCount > 1 ? "s" : ""} queued for review.`,
        })
      } else {
        toast({
          title: "Staging Partially Completed",
          description: `${successCount} staged, ${failCount} failed.`,
          variant: "destructive",
        })
      }
    } else {
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/bridge",
            action: action === "delete" ? "remove" : action,
            id,
          })
          if (result.success) {
            successCount++
          } else {
            failCount++
          }
        } catch {
          failCount++
        }
      }

      setBulkActionLoading(false)
      setSelectedBridgeIds(new Set())
      fetchData("bridges", false)

      if (failCount === 0) {
        toast({
          title: "Bulk Action Completed",
          description: `Successfully ${action === "delete" ? "deleted" : action + "d"} ${successCount} bridge${successCount > 1 ? "s" : ""}.`,
        })
      } else {
        toast({
          title: "Bulk Action Partially Completed",
          description: `${successCount} succeeded, ${failCount} failed.`,
          variant: "destructive",
        })
      }
    }
  }

  const handleDeletePort = (port: BridgePortData) => {
    setDeletingPort(port)
  }

  const handleDeleteBridge = (bridge: BridgeData) => {
    setDeletingBridge(bridge)
  }

  const handleDeleteBridgeSuccess = () => {
    if (stagingEnabled) {
      toast({
        title: "Delete Staged",
        description: `Deletion of ${deletingBridge?.name || "Bridge"} has been queued for review.`,
      })
    } else {
      toast({
        title: "Bridge Deleted",
        description: `${deletingBridge?.name || "Bridge"} has been deleted.`,
      })
      fetchData("bridges", false)
    }
  }

  const handleDeleteSuccess = () => {
    if (stagingEnabled) {
      toast({
        title: "Delete Staged",
        description: `Deletion of ${deletingPort?.interface || "Port"} has been queued for review.`,
      })
    } else {
      toast({
        title: "Bridge Port Deleted",
        description: `${deletingPort?.interface || "Port"} has been removed from bridge.`,
      })
      fetchData("ports", false)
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
        <Button variant="outline" size="sm" onClick={() => fetchData(activeTab, true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
            Bridge ({activeTab === "bridges" ? filteredBridges.length : filteredPorts.length}{searchQuery && ` of ${activeTab === "bridges" ? bridges.length : ports.length}`})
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

        {canManageDevices && activeTab === "bridges" && (
          <Button asChild size="sm">
            <Link href={`/devices/${deviceId}/bridge/new`}>
              <Plus className="h-4 w-4 mr-2" />
              Add Bridge
            </Link>
          </Button>
        )}
        {canManageDevices && activeTab === "ports" && (
          <Button asChild size="sm">
            <Link href={`/devices/${deviceId}/bridge/ports/new`}>
              <Plus className="h-4 w-4 mr-2" />
              Add Port
            </Link>
          </Button>
        )}
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => setActiveTab("bridges")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "bridges" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Bridges
        </button>
        <button
          onClick={() => setActiveTab("ports")}
          className={`px-4 py-2 text-sm rounded-lg transition-colors ${
            activeTab === "ports" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Ports
        </button>
      </div>

      {/* Bulk Actions Bar for Bridges */}
      {canManageDevices && activeTab === "bridges" && selectedBridgeIds.size > 0 && (
        <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
          <span className="text-sm text-foreground font-medium">
            {selectedBridgeIds.size} selected
          </span>
          {stagingEnabled && (
            <>
              <div className="h-4 w-px bg-border" />
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <GitBranch className="h-3 w-3" />
                Staging
              </span>
            </>
          )}
          <div className="h-4 w-px bg-border" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkBridgeAction("enable")}
            disabled={bulkActionLoading}
          >
            <Power className="h-4 w-4 mr-1" />
            {stagingEnabled ? "Stage Enable" : "Enable"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkBridgeAction("disable")}
            disabled={bulkActionLoading}
          >
            <PowerOff className="h-4 w-4 mr-1" />
            {stagingEnabled ? "Stage Disable" : "Disable"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkBridgeAction("delete")}
            disabled={bulkActionLoading}
            className={stagingEnabled ? "" : "text-destructive hover:text-destructive"}
          >
            {stagingEnabled ? <GitBranch className="h-4 w-4 mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
            {stagingEnabled ? "Stage Delete" : "Delete"}
          </Button>
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedBridgeIds(new Set())}
            disabled={bulkActionLoading}
          >
            Clear
          </Button>
          {bulkActionLoading && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
      )}

      {/* Bulk Actions Bar for Ports */}
      {canManageDevices && activeTab === "ports" && selectedIds.size > 0 && (
        <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
          <span className="text-sm text-foreground font-medium">
            {selectedIds.size} selected
          </span>
          {stagingEnabled && (
            <>
              <div className="h-4 w-px bg-border" />
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <GitBranch className="h-3 w-3" />
                Staging
              </span>
            </>
          )}
          <div className="h-4 w-px bg-border" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkAction("enable")}
            disabled={bulkActionLoading}
          >
            <Power className="h-4 w-4 mr-1" />
            {stagingEnabled ? "Stage Enable" : "Enable"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkAction("disable")}
            disabled={bulkActionLoading}
          >
            <PowerOff className="h-4 w-4 mr-1" />
            {stagingEnabled ? "Stage Disable" : "Disable"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => handleBulkAction("delete")}
            disabled={bulkActionLoading}
            className={stagingEnabled ? "" : "text-destructive hover:text-destructive"}
          >
            {stagingEnabled ? <GitBranch className="h-4 w-4 mr-1" /> : <Trash2 className="h-4 w-4 mr-1" />}
            {stagingEnabled ? "Stage Delete" : "Delete"}
          </Button>
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedIds(new Set())}
            disabled={bulkActionLoading}
          >
            Clear
          </Button>
          {bulkActionLoading && <Loader2 className="h-4 w-4 animate-spin" />}
        </div>
      )}

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          {activeTab === "bridges" ? (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">
                    {canManageDevices && (
                      <Checkbox
                        checked={selectedBridgeIds.size === filteredBridges.length && filteredBridges.length > 0}
                        onCheckedChange={toggleSelectAllBridges}
                        aria-label="Select all"
                      />
                    )}
                  </th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">MAC Address</th>
                  <th className="p-4 text-left font-medium">Protocol Mode</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">IGMP Snooping</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-right font-medium w-20">{canManageDevices && "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {filteredBridges.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-muted-foreground">
                      <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>{searchQuery ? `No bridges match "${searchQuery}"` : "No bridges configured"}</p>
                      {!searchQuery && (
                        <>
                          <p className="text-sm mt-2">Create a bridge interface for Layer 2 switching</p>
                          {canManageDevices && (
                            <Button asChild size="sm" className="mt-4">
                              <Link href={`/devices/${deviceId}/bridge/new`}>
                                <Plus className="h-4 w-4 mr-2" />
                                Create Bridge
                              </Link>
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredBridges.map((bridge, idx) => {
                    const bridgeId = getBridgeId(bridge)
                    const encodedBridgeId = encodeURIComponent(bridgeId)
                    return (
                      <tr
                        key={`${bridge.name}-${idx}`}
                        className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                          isDisabled(bridge) ? "opacity-50" : ""
                        } ${selectedBridgeIds.has(bridgeId) ? "bg-secondary/30" : ""}`}
                      >
                        <td className="p-4">
                          {canManageDevices && (
                            <Checkbox
                              checked={selectedBridgeIds.has(bridgeId)}
                              onCheckedChange={() => toggleSelectBridge(bridgeId)}
                              aria-label={`Select ${bridge.name}`}
                            />
                          )}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-2">
                            <Layers className="h-4 w-4 text-foreground" />
                            <span className="text-sm font-medium text-foreground">{bridge.name || "-"}</span>
                          </div>
                        </td>
                        <td className="p-4">
                          {bridge.mac_address ? (
                            <MacAddress mac={bridge.mac_address} className="text-muted-foreground" />
                          ) : (
                            <span className="text-sm text-muted-foreground">-</span>
                          )}
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{bridge.protocol_mode || "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{bridge.actual_mtu || bridge.mtu || "-"}</span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                              bridge.igmp_snooping === "true"
                                ? "bg-secondary text-foreground"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            {bridge.igmp_snooping === "true" ? "Enabled" : "Disabled"}
                          </span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                              isDisabled(bridge)
                                ? "bg-secondary text-muted-foreground"
                                : isRunning(bridge)
                                ? "bg-secondary text-foreground"
                                : "bg-destructive/10 text-destructive"
                            }`}
                          >
                            {isDisabled(bridge) ? "disabled" : isRunning(bridge) ? "running" : "down"}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          {canManageDevices && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 p-0"
                                  disabled={actionLoading === bridgeId}
                                >
                                  {actionLoading === bridgeId ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <MoreHorizontal className="h-4 w-4" />
                                  )}
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link href={`/devices/${deviceId}/bridge/${encodedBridgeId}`}>
                                    <Pencil className="h-4 w-4 mr-2" />
                                    Edit
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleToggleBridgeDisabled(bridge)}>
                                  {isDisabled(bridge) ? (
                                    <>
                                      <Power className="h-4 w-4 mr-2" />
                                      {stagingEnabled ? "Stage Enable" : "Enable"}
                                    </>
                                  ) : (
                                    <>
                                      <PowerOff className="h-4 w-4 mr-2" />
                                      {stagingEnabled ? "Stage Disable" : "Disable"}
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => handleDeleteBridge(bridge)}
                                  className={stagingEnabled ? "" : "text-destructive focus:text-destructive"}
                                >
                                  {stagingEnabled ? (
                                    <>
                                      <GitBranch className="h-4 w-4 mr-2" />
                                      Stage Delete
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      Delete
                                    </>
                                  )}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">
                    {canManageDevices && (
                      <Checkbox
                        checked={selectedIds.size === filteredPorts.length && filteredPorts.length > 0}
                        onCheckedChange={toggleSelectAll}
                        aria-label="Select all"
                      />
                    )}
                  </th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">Bridge</th>
                  <th className="p-4 text-left font-medium">PVID</th>
                  <th className="p-4 text-left font-medium">Priority</th>
                  <th className="p-4 text-left font-medium">Path Cost</th>
                  <th className="p-4 text-left font-medium">Edge</th>
                  <th className="p-4 text-left font-medium">HW Offload</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-right font-medium w-20">{canManageDevices && "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {filteredPorts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center text-muted-foreground">
                      <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
                      <p>{searchQuery ? `No ports match "${searchQuery}"` : "No bridge ports configured"}</p>
                      {!searchQuery && (
                        <>
                          <p className="text-sm mt-2">Add interfaces to a bridge to enable Layer 2 switching</p>
                          {canManageDevices && (
                            <Button asChild size="sm" className="mt-4">
                              <Link href={`/devices/${deviceId}/bridge/ports/new`}>
                                <Plus className="h-4 w-4 mr-2" />
                                Add First Port
                              </Link>
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredPorts.map((port, idx) => {
                    const portId = getPortId(port)
                    const encodedPortId = encodeURIComponent(portId)
                    return (
                      <tr
                        key={`${port.interface}-${idx}`}
                        className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                          isDisabled(port) ? "opacity-50" : ""
                        } ${selectedIds.has(portId) ? "bg-secondary/30" : ""}`}
                      >
                        <td className="p-4">
                          {canManageDevices && (
                            <Checkbox
                              checked={selectedIds.has(portId)}
                              onCheckedChange={() => toggleSelect(portId)}
                              aria-label={`Select ${port.interface}`}
                            />
                          )}
                        </td>
                        <td className="p-4">
                          <span className="text-sm font-medium text-foreground">{port.interface || "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-foreground">{port.bridge || "-"}</span>
                        </td>
                        <td className="p-4">
                          <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            {port.pvid || "1"}
                          </span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{port.priority || "0x80"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{port.path_cost || "10"}</span>
                        </td>
                        <td className="p-4">
                          <span className="text-sm text-muted-foreground">{port.edge || "auto"}</span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                              port.hw === "true"
                                ? "bg-secondary text-foreground"
                                : "bg-secondary text-muted-foreground"
                            }`}
                          >
                            {port.hw === "true" ? "Yes" : "No"}
                          </span>
                        </td>
                        <td className="p-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-xs font-medium ${
                              isDisabled(port)
                                ? "bg-secondary text-muted-foreground"
                                : port.inactive === "true"
                                ? "bg-secondary text-muted-foreground"
                                : "bg-secondary text-foreground"
                            }`}
                          >
                            {isDisabled(port) ? "disabled" : port.inactive === "true" ? "inactive" : "active"}
                          </span>
                        </td>
                        <td className="p-4 text-right">
                          {canManageDevices && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 w-8 p-0"
                                  disabled={actionLoading === portId}
                                >
                                  {actionLoading === portId ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <MoreHorizontal className="h-4 w-4" />
                                  )}
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem asChild>
                                  <Link href={`/devices/${deviceId}/bridge/ports/${encodedPortId}`}>
                                    <Pencil className="h-4 w-4 mr-2" />
                                    Edit
                                  </Link>
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => handleTogglePortDisabled(port)}>
                                  {isDisabled(port) ? (
                                    <>
                                      <Power className="h-4 w-4 mr-2" />
                                      {stagingEnabled ? "Stage Enable" : "Enable"}
                                    </>
                                  ) : (
                                    <>
                                      <PowerOff className="h-4 w-4 mr-2" />
                                      {stagingEnabled ? "Stage Disable" : "Disable"}
                                    </>
                                  )}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => handleDeletePort(port)}
                                  className={stagingEnabled ? "" : "text-destructive focus:text-destructive"}
                                >
                                  {stagingEnabled ? (
                                    <>
                                      <GitBranch className="h-4 w-4 mr-2" />
                                      Stage Delete
                                    </>
                                  ) : (
                                    <>
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      Delete
                                    </>
                                  )}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Delete Bridge Port Dialog */}
      <DeleteResourceDialog
        open={!!deletingPort}
        onOpenChange={(open) => !open && setDeletingPort(null)}
        deviceId={deviceId}
        resource="/interface/bridge/port"
        resourceId={getPortId(deletingPort)}
        resourceName={deletingPort?.interface || "this port"}
        resourceType="Bridge Port"
        onSuccess={handleDeleteSuccess}
      />

      {/* Delete Bridge Dialog */}
      <DeleteResourceDialog
        open={!!deletingBridge}
        onOpenChange={(open) => !open && setDeletingBridge(null)}
        deviceId={deviceId}
        resource="/interface/bridge"
        resourceId={getBridgeId(deletingBridge)}
        resourceName={deletingBridge?.name || "this bridge"}
        resourceType="Bridge"
        onSuccess={handleDeleteBridgeSuccess}
      />
    </div>
  )
}
