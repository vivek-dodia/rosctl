"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import Link from "next/link"
import { Loader2, RefreshCw, Cable, Search, X, Plus, Pencil, Trash2, Power, PowerOff, MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { DeleteResourceDialog } from "@/components/dialogs/delete-resource-dialog"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SectionError } from "@/components/section-error"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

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

interface BridgePortsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function BridgePortsSection({ deviceId, refreshKey }: BridgePortsSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()

  const [ports, setPorts] = useState<BridgePortData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterBridge, setFilterBridge] = useState<string>("all")

  // Dialog state
  const [deletingPort, setDeletingPort] = useState<BridgePortData | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkActionLoading, setBulkActionLoading] = useState(false)

  // Get unique bridge names for filter dropdown
  const uniqueBridges = useMemo(() =>
    Array.from(new Set(ports.map(p => p.bridge).filter(Boolean))).sort() as string[],
    [ports]
  )

  // Filter based on search query and bridge filter
  const filteredPorts = useMemo(() => ports.filter(port => {
    if (filterBridge !== "all" && port.bridge !== filterBridge) return false
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      port.interface?.toLowerCase().includes(query) ||
      port.bridge?.toLowerCase().includes(query) ||
      port.pvid?.toLowerCase().includes(query) ||
      port.comment?.toLowerCase().includes(query)
    )
  }), [ports, filterBridge, searchQuery])

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/bridge/port/print detail")
      if (result.success && result.data) {
        setPorts(result.data as BridgePortData[])
        setSelectedIds(new Set())
      } else {
        setError(result.error || "Failed to fetch bridge ports")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge ports")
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

  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(false)
    }
  }, [refreshKey, fetchData])

  const isDisabled = (port: BridgePortData) => port.disabled === "true"

  const getPortId = (port: BridgePortData | null): string => {
    if (!port) return ""
    return port.id || port[".id"] || ""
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

  // Action handlers
  const handlePortAction = async (port: BridgePortData, action: "enable" | "disable") => {
    const portId = getPortId(port)
    if (!portId) return

    setActionLoading(portId)
    try {
      if (stagingEnabled && staging) {
        await staging.stageChange(
          {
            resource: "/interface/bridge/port",
            action: action,
            resource_item_id: portId,
          },
          `${action === "enable" ? "Enable" : "Disable"} bridge port ${port.interface || portId}`
        )
        toast({ description: `Staged: ${action} port ${port.interface || portId}` })
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/port",
          action: action,
          id: portId,
        })
        if (result.success) {
          toast({ description: `Port ${action}d successfully` })
          fetchData(false)
        } else {
          toast({ variant: "destructive", description: result.error || `Failed to ${action} port` })
        }
      }
    } catch (err) {
      toast({ variant: "destructive", description: `Failed to ${action} port` })
    } finally {
      setActionLoading(null)
    }
  }

  // Bulk actions
  const handleBulkAction = async (action: "enable" | "disable" | "remove") => {
    if (selectedIds.size === 0) return

    setBulkActionLoading(true)
    const ids = Array.from(selectedIds)
    let successCount = 0
    let failCount = 0

    if (stagingEnabled && staging) {
      for (const id of ids) {
        try {
          await staging.stageChange(
            {
              resource: "/interface/bridge/port",
              action: action,
              resource_item_id: id,
            },
            `${action === "remove" ? "Remove" : action === "enable" ? "Enable" : "Disable"} bridge port ${id}`
          )
          successCount++
        } catch {
          failCount++
        }
      }
      setBulkActionLoading(false)
      setSelectedIds(new Set())
      if (failCount === 0) {
        toast({ description: `Staged ${successCount} port change(s)` })
      } else {
        toast({ variant: "destructive", description: `${successCount} staged, ${failCount} failed` })
      }
    } else {
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/bridge/port",
            action: action,
            id: id,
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
      fetchData(false)
      if (failCount === 0) {
        toast({ description: `${successCount} port(s) ${action === "remove" ? "removed" : action + "d"} successfully` })
      } else {
        toast({ variant: "destructive", description: `${successCount} succeeded, ${failCount} failed` })
      }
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
      <SectionError error={error} onRetry={() => fetchData(true)} />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Bridge Ports</h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          {canManageDevices && (
            <Link href={`/devices/${deviceId}/bridge/ports/new`}>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Add Port
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Search and Bulk Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ports..."
            className="w-full h-9 pl-9 pr-9 text-sm bg-card border border-border rounded-lg text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-foreground/20"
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

        {uniqueBridges.length > 1 && (
          <Select value={filterBridge} onValueChange={setFilterBridge}>
            <SelectTrigger size="sm" className="w-auto min-w-[120px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Bridges</SelectItem>
              {uniqueBridges.map(bridge => (
                <SelectItem key={bridge} value={bridge}>{bridge}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {canManageDevices && selectedIds.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{selectedIds.size} selected</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleBulkAction("enable")}
              disabled={bulkActionLoading}
            >
              <Power className="h-4 w-4 mr-1" />
              Enable
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleBulkAction("disable")}
              disabled={bulkActionLoading}
            >
              <PowerOff className="h-4 w-4 mr-1" />
              Disable
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleBulkAction("remove")}
              disabled={bulkActionLoading}
              className="text-red-500 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              Remove
            </Button>
          </div>
        )}
      </div>

      {/* Ports Table */}
      {filteredPorts.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center">
          <Cable className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
          <h3 className="text-lg font-medium text-foreground mb-2">No Bridge Ports</h3>
          <p className="text-sm text-muted-foreground mb-4">
            {searchQuery ? "No ports match your search" : "No interfaces are added to any bridge"}
          </p>
          {!searchQuery && canManageDevices && (
            <Link href={`/devices/${deviceId}/bridge/ports/new`}>
              <Button size="sm">
                <Plus className="h-4 w-4 mr-2" />
                Add Port to Bridge
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-3 text-left">
                    {canManageDevices && (
                      <Checkbox
                        checked={selectedIds.size === filteredPorts.length && filteredPorts.length > 0}
                        onCheckedChange={toggleSelectAll}
                      />
                    )}
                  </th>
                  <th className="p-3 text-left font-medium">Interface</th>
                  <th className="p-3 text-left font-medium">Bridge</th>
                  <th className="p-3 text-left font-medium">PVID</th>
                  <th className="p-3 text-left font-medium">Priority</th>
                  <th className="p-3 text-left font-medium">Path Cost</th>
                  <th className="p-3 text-left font-medium">HW</th>
                  <th className="p-3 text-left font-medium">Edge</th>
                  <th className="p-3 text-left font-medium">Status</th>
                  <th className="p-3 text-left font-medium">{canManageDevices && "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {filteredPorts.map((port, idx) => {
                  const portId = getPortId(port)
                  const disabled = isDisabled(port)
                  const inactive = port.inactive === "true"

                  return (
                    <tr
                      key={`${portId}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${disabled ? "opacity-60" : ""}`}
                    >
                      <td className="p-3">
                        {canManageDevices && (
                          <Checkbox
                            checked={selectedIds.has(portId)}
                            onCheckedChange={() => toggleSelect(portId)}
                          />
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{port.interface || "-"}</span>
                        {port.comment && (
                          <span className="text-xs text-muted-foreground block">{port.comment}</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.pvid || "1"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.priority || "128"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.path_cost || "10"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${port.hw === "true" || port.hw === "yes" ? "text-foreground" : "text-muted-foreground"}`}>
                          {port.hw === "true" || port.hw === "yes" ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{port.edge || "auto"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${disabled ? "text-muted-foreground" : inactive ? "text-yellow-500" : "text-foreground"}`}>
                          {disabled ? "Disabled" : inactive ? "Inactive" : "Active"}
                        </span>
                      </td>
                      <td className="p-3">
                        {canManageDevices && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" disabled={actionLoading === portId}>
                                {actionLoading === portId ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-4 w-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <Link href={`/devices/${deviceId}/bridge/ports/${encodeURIComponent(portId)}`}>
                                  <Pencil className="h-4 w-4 mr-2" />
                                  Edit
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {disabled ? (
                                <DropdownMenuItem onClick={() => handlePortAction(port, "enable")}>
                                  <Power className="h-4 w-4 mr-2" />
                                  Enable
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => handlePortAction(port, "disable")}>
                                  <PowerOff className="h-4 w-4 mr-2" />
                                  Disable
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeletingPort(port)}
                                className="text-red-500 focus:text-red-500"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Remove
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <DeleteResourceDialog
        open={!!deletingPort}
        onOpenChange={(open) => !open && setDeletingPort(null)}
        deviceId={deviceId}
        resource="/interface/bridge/port"
        resourceId={getPortId(deletingPort)}
        resourceName={deletingPort?.interface || ""}
        resourceType="Bridge Port"
        onSuccess={() => {
          setDeletingPort(null)
          fetchData(false)
        }}
      />
    </div>
  )
}
