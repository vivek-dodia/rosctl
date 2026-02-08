"use client"

import { useEffect, useState, useCallback } from "react"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

interface VlanInterface {
  id?: string
  ".id"?: string
  _index?: string
  name?: string
  mtu?: string
  mac_address?: string
  arp?: string
  vlan_id?: string
  interface?: string
  use_service_tag?: string
  running?: string
  disabled?: string
  comment?: string
}

interface VlansSectionProps {
  deviceId: number
  refreshKey?: number
}

export function VlansSection({ deviceId, refreshKey }: VlansSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()

  const [vlans, setVlans] = useState<VlanInterface[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterInterface, setFilterInterface] = useState<string>("all")
  const [filterStatus, setFilterStatus] = useState<string>("all")

  // Dialog state (only for delete)
  const [deletingVlan, setDeletingVlan] = useState<VlanInterface | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkActionLoading, setBulkActionLoading] = useState(false)

  const isRunning = (vlan: VlanInterface) => vlan.running === "true"
  const isDisabled = (vlan: VlanInterface) => vlan.disabled === "true"

  // Get unique parent interfaces for filter dropdown
  const uniqueInterfaces = Array.from(new Set(vlans.map(v => v.interface).filter(Boolean))).sort() as string[]

  // Filter vlans based on search query and dropdown filters
  const filteredVlans = vlans.filter(vlan => {
    if (filterInterface !== "all" && vlan.interface !== filterInterface) return false
    if (filterStatus !== "all") {
      if (filterStatus === "running" && !isRunning(vlan)) return false
      if (filterStatus === "stopped" && (isRunning(vlan) || isDisabled(vlan))) return false
      if (filterStatus === "disabled" && !isDisabled(vlan)) return false
    }
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      vlan.name?.toLowerCase().includes(query) ||
      vlan.vlan_id?.toLowerCase().includes(query) ||
      vlan.interface?.toLowerCase().includes(query) ||
      vlan.mac_address?.toLowerCase().includes(query) ||
      vlan.comment?.toLowerCase().includes(query)
    )
  })

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const vlansResult = await api.executeCommand(deviceId, "/interface/vlan/print")

      if (vlansResult.success && vlansResult.data) {
        setVlans(vlansResult.data as VlanInterface[])
        // Clear selection when data refreshes
        setSelectedIds(new Set())
      } else {
        setError(vlansResult.error || "Failed to fetch VLANs")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch VLANs")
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

  const getVlanId = (vlan: VlanInterface | null): string => {
    if (!vlan) return ""
    return vlan.id || vlan[".id"] || ""
  }

  // Selection handlers
  const toggleSelectAll = () => {
    if (selectedIds.size === filteredVlans.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(filteredVlans.map(v => getVlanId(v)).filter(Boolean)))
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

  const handleToggleDisabled = async (vlan: VlanInterface) => {
    const vlanId = getVlanId(vlan)
    if (!vlanId) return

    setActionLoading(vlanId)
    try {
      const action = isDisabled(vlan) ? "enable" : "disable"

      if (stagingEnabled && staging) {
        // Stage the action
        const result = await staging.stageChange(
          {
            resource: "/interface/vlan",
            action,
            resource_item_id: vlanId,
          },
          `${action === "enable" ? "Enable" : "Disable"} VLAN ${vlan.name}`
        )

        if (result) {
          toast({
            title: "Change Staged",
            description: `${action === "enable" ? "Enable" : "Disable"} ${vlan.name} has been queued for review.`,
          })
        } else {
          toast({
            title: "Staging Failed",
            description: `Failed to stage ${action} operation`,
            variant: "destructive",
          })
        }
      } else {
        // Execute directly
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/vlan",
          action,
          id: vlanId,
        })

        if (result.success) {
          toast({
            title: `VLAN ${action === "enable" ? "Enabled" : "Disabled"}`,
            description: `${vlan.name} has been ${action}d.`,
          })
          fetchData(false)
        } else {
          toast({
            title: "Operation Failed",
            description: result.error || `Failed to ${action} VLAN`,
            variant: "destructive",
          })
        }
      }
    } catch (err) {
      toast({
        title: "Operation Failed",
        description: err instanceof Error ? err.message : "Failed to toggle VLAN status",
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
      // Stage all actions
      for (const id of ids) {
        const vlan = vlans.find(v => getVlanId(v) === id)
        try {
          const result = await staging.stageChange(
            {
              resource: "/interface/vlan",
              action: action === "delete" ? "remove" : action,
              resource_item_id: id,
            },
            `${action === "delete" ? "Delete" : action === "enable" ? "Enable" : "Disable"} VLAN ${vlan?.name || id}`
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
          description: `${successCount} VLAN ${action === "delete" ? "deletion" : action}${successCount > 1 ? "s" : ""} queued for review.`,
        })
      } else {
        toast({
          title: "Staging Partially Completed",
          description: `${successCount} staged, ${failCount} failed.`,
          variant: "destructive",
        })
      }
    } else {
      // Execute directly
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/vlan",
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
      fetchData(false)

      if (failCount === 0) {
        toast({
          title: "Bulk Action Completed",
          description: `Successfully ${action === "delete" ? "deleted" : action + "d"} ${successCount} VLAN${successCount > 1 ? "s" : ""}.`,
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

  const handleDelete = (vlan: VlanInterface) => {
    setDeletingVlan(vlan)
  }

  const handleDeleteSuccess = () => {
    if (stagingEnabled) {
      toast({
        title: "Delete Staged",
        description: `Deletion of ${deletingVlan?.name || "VLAN"} has been queued for review.`,
      })
    } else {
      toast({
        title: "VLAN Deleted",
        description: `${deletingVlan?.name || "VLAN"} has been deleted.`,
      })
      fetchData(false)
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

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
            VLANs ({filteredVlans.length}{searchQuery && ` of ${vlans.length}`})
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
          {uniqueInterfaces.length > 1 && (
            <Select value={filterInterface} onValueChange={setFilterInterface}>
              <SelectTrigger size="sm" className="w-auto min-w-[120px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Interfaces</SelectItem>
                {uniqueInterfaces.map(iface => (
                  <SelectItem key={iface} value={iface}>{iface}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger size="sm" className="w-auto min-w-[100px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="running">Running</SelectItem>
              <SelectItem value="stopped">Stopped</SelectItem>
              <SelectItem value="disabled">Disabled</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {canManageDevices && (
          <Button asChild size="sm">
            <Link href={`/devices/${deviceId}/vlans/new`}>
              <Plus className="h-4 w-4 mr-2" />
              Add VLAN
            </Link>
          </Button>
        )}
      </div>

      {/* Bulk Actions Bar */}
      {canManageDevices && selectedIds.size > 0 && (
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

      {filteredVlans.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No VLANs match "${searchQuery}"` : "No VLAN interfaces configured"}</p>
          {!searchQuery && (
            <>
              <p className="text-sm mt-2">VLANs allow network segmentation on a single physical interface</p>
              {canManageDevices && (
                <Button asChild size="sm" className="mt-4">
                  <Link href={`/devices/${deviceId}/vlans/new`}>
                    <Plus className="h-4 w-4 mr-2" />
                    Create First VLAN
                  </Link>
                </Button>
              )}
            </>
          )}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">
                    {canManageDevices && (
                      <Checkbox
                        checked={selectedIds.size === filteredVlans.length && filteredVlans.length > 0}
                        onCheckedChange={toggleSelectAll}
                        aria-label="Select all"
                      />
                    )}
                  </th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">VLAN ID</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">ARP</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                  <th className="p-4 text-right font-medium w-20">
                    {canManageDevices && "Actions"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredVlans.map((vlan, idx) => {
                  const vlanId = getVlanId(vlan)
                  const encodedVlanId = encodeURIComponent(vlanId)
                  return (
                    <tr
                      key={vlanId || `${vlan.name}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                        isDisabled(vlan) ? "opacity-50" : ""
                      } ${selectedIds.has(vlanId) ? "bg-secondary/30" : ""}`}
                    >
                      <td className="p-4">
                        {canManageDevices && (
                          <Checkbox
                            checked={selectedIds.has(vlanId)}
                            onCheckedChange={() => toggleSelect(vlanId)}
                            aria-label={`Select ${vlan.name}`}
                          />
                        )}
                      </td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          <Layers className="h-4 w-4 text-foreground" />
                          <span className="text-sm font-medium text-foreground">{vlan.name || "-"}</span>
                        </div>
                      </td>
                      <td className="p-4">
                        <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                          {vlan.vlan_id || "-"}
                        </span>
                      </td>
                      <td className="p-4">
                        <code className="text-sm text-muted-foreground">{vlan.interface || "-"}</code>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground">{vlan.mtu || "1500"}</span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground capitalize">{vlan.arp || "enabled"}</span>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          isDisabled(vlan)
                            ? "bg-muted text-muted-foreground"
                            : isRunning(vlan)
                            ? "bg-secondary text-foreground"
                            : "bg-secondary text-muted-foreground"
                        }`}>
                          {isDisabled(vlan) ? "Disabled" : isRunning(vlan) ? "Running" : "Stopped"}
                        </span>
                      </td>
                      <td className="p-4">
                        <span className="text-sm text-muted-foreground truncate max-w-32 block">
                          {vlan.comment || "-"}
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
                                disabled={actionLoading === vlanId}
                              >
                                {actionLoading === vlanId ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-4 w-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <Link href={`/devices/${deviceId}/vlans/${encodedVlanId}`}>
                                  <Pencil className="h-4 w-4 mr-2" />
                                  Edit
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleToggleDisabled(vlan)}>
                                {isDisabled(vlan) ? (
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
                                onClick={() => handleDelete(vlan)}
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
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Delete VLAN Dialog */}
      <DeleteResourceDialog
        open={!!deletingVlan}
        onOpenChange={(open) => !open && setDeletingVlan(null)}
        deviceId={deviceId}
        resource="/interface/vlan"
        resourceId={getVlanId(deletingVlan)}
        resourceName={deletingVlan?.name || "this VLAN"}
        resourceType="VLAN"
        onSuccess={handleDeleteSuccess}
      />
    </div>
  )
}
