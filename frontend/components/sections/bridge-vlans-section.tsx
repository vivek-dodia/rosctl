"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Loader2, RefreshCw, Network, Search, X, Trash2, Power, PowerOff, MoreHorizontal } from "lucide-react"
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

interface BridgeVlanData {
  id?: string
  ".id"?: string
  _index?: string
  bridge?: string
  vlan_ids?: string
  tagged?: string
  untagged?: string
  current_tagged?: string
  current_untagged?: string
  disabled?: string
  dynamic?: string
  comment?: string
}

interface BridgeVlansSectionProps {
  deviceId: number
  refreshKey?: number
}

export function BridgeVlansSection({ deviceId, refreshKey }: BridgeVlansSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()

  const [vlans, setVlans] = useState<BridgeVlanData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterBridge, setFilterBridge] = useState<string>("all")

  // Dialog state
  const [deletingVlan, setDeletingVlan] = useState<BridgeVlanData | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkActionLoading, setBulkActionLoading] = useState(false)

  // Get unique bridge names for filter dropdown
  const uniqueBridges = useMemo(() =>
    Array.from(new Set(vlans.map(v => v.bridge).filter(Boolean))).sort() as string[],
    [vlans]
  )

  // Filter based on search query and bridge filter
  const filteredVlans = useMemo(() => vlans.filter(vlan => {
    if (filterBridge !== "all" && vlan.bridge !== filterBridge) return false
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      vlan.bridge?.toLowerCase().includes(query) ||
      vlan.vlan_ids?.toLowerCase().includes(query) ||
      vlan.tagged?.toLowerCase().includes(query) ||
      vlan.untagged?.toLowerCase().includes(query) ||
      vlan.comment?.toLowerCase().includes(query)
    )
  }), [vlans, filterBridge, searchQuery])

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/bridge/vlan/print detail")
      if (result.success && result.data) {
        setVlans(result.data as BridgeVlanData[])
        setSelectedIds(new Set())
      } else {
        setError(result.error || "Failed to fetch bridge VLANs")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge VLANs")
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

  const isDisabled = (vlan: BridgeVlanData) => vlan.disabled === "true"
  const isDynamic = (vlan: BridgeVlanData) => vlan.dynamic === "true"

  // Parse comma-separated interface list into array
  const parseInterfaces = (interfaces: string | undefined): string[] => {
    if (!interfaces) return []
    return interfaces.split(",").map(i => i.trim()).filter(Boolean)
  }

  const getVlanId = (vlan: BridgeVlanData | null): string => {
    if (!vlan) return ""
    return vlan.id || vlan[".id"] || ""
  }

  // Selection handlers
  const toggleSelectAll = () => {
    const selectableVlans = filteredVlans.filter(v => !isDynamic(v))
    if (selectedIds.size === selectableVlans.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectableVlans.map(v => getVlanId(v)).filter(Boolean)))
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
  const handleVlanAction = async (vlan: BridgeVlanData, action: "enable" | "disable") => {
    const vlanId = getVlanId(vlan)
    if (!vlanId) return

    setActionLoading(vlanId)
    try {
      if (stagingEnabled && staging) {
        await staging.stageChange(
          {
            resource: "/interface/bridge/vlan",
            action: action,
            resource_item_id: vlanId,
          },
          `${action === "enable" ? "Enable" : "Disable"} bridge VLAN ${vlan.vlan_ids || vlanId}`
        )
        toast({ description: `Staged: ${action} VLAN ${vlan.vlan_ids || vlanId}` })
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/vlan",
          action: action,
          id: vlanId,
        })
        if (result.success) {
          toast({ description: `VLAN entry ${action}d successfully` })
          fetchData(false)
        } else {
          toast({ variant: "destructive", description: result.error || `Failed to ${action} VLAN entry` })
        }
      }
    } catch (err) {
      toast({ variant: "destructive", description: `Failed to ${action} VLAN entry` })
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
              resource: "/interface/bridge/vlan",
              action: action,
              resource_item_id: id,
            },
            `${action === "remove" ? "Remove" : action === "enable" ? "Enable" : "Disable"} bridge VLAN ${id}`
          )
          successCount++
        } catch {
          failCount++
        }
      }
      setBulkActionLoading(false)
      setSelectedIds(new Set())
      if (failCount === 0) {
        toast({ description: `Staged ${successCount} VLAN change(s)` })
      } else {
        toast({ variant: "destructive", description: `${successCount} staged, ${failCount} failed` })
      }
    } else {
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/bridge/vlan",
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
        toast({ description: `${successCount} VLAN(s) ${action === "remove" ? "removed" : action + "d"} successfully` })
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
        <h2 className="text-lg font-semibold text-foreground">Bridge VLANs</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Info Banner */}
      <div className="bg-secondary/50 rounded-lg p-3 text-sm text-muted-foreground">
        Bridge VLAN table entries define which VLANs are allowed on each port. Enable VLAN filtering on the bridge to use this feature.
      </div>

      {/* Search and Bulk Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search VLANs..."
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

      {/* VLANs Table */}
      {filteredVlans.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center">
          <Network className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
          <h3 className="text-lg font-medium text-foreground mb-2">No Bridge VLANs</h3>
          <p className="text-sm text-muted-foreground">
            {searchQuery ? "No VLANs match your search" : "No VLAN table entries configured. Enable VLAN filtering on the bridge and add VLAN entries."}
          </p>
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
                        checked={selectedIds.size === filteredVlans.filter(v => !isDynamic(v)).length && filteredVlans.length > 0}
                        onCheckedChange={toggleSelectAll}
                      />
                    )}
                  </th>
                  <th className="p-3 text-left font-medium">Bridge</th>
                  <th className="p-3 text-left font-medium">VLAN IDs</th>
                  <th className="p-3 text-left font-medium">Tagged</th>
                  <th className="p-3 text-left font-medium">Untagged</th>
                  <th className="p-3 text-left font-medium">Type</th>
                  <th className="p-3 text-left font-medium">Status</th>
                  <th className="p-3 text-left font-medium">{canManageDevices && "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {filteredVlans.map((vlan, idx) => {
                  const vlanId = getVlanId(vlan)
                  const disabled = isDisabled(vlan)
                  const dynamic = isDynamic(vlan)

                  return (
                    <tr
                      key={`${vlanId}-${idx}`}
                      className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${disabled ? "opacity-60" : ""}`}
                    >
                      <td className="p-3">
                        {canManageDevices && (
                          <Checkbox
                            checked={selectedIds.has(vlanId)}
                            onCheckedChange={() => toggleSelect(vlanId)}
                            disabled={dynamic}
                          />
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm font-medium text-foreground">{vlan.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-foreground font-mono">{vlan.vlan_ids || "-"}</span>
                      </td>
                      <td className="p-3">
                        {(() => {
                          const interfaces = parseInterfaces(vlan.tagged || vlan.current_tagged)
                          if (interfaces.length === 0) return <span className="text-sm text-muted-foreground">-</span>
                          return (
                            <div className="flex flex-wrap gap-1 max-w-[300px]">
                              {interfaces.map((iface, i) => (
                                <span
                                  key={i}
                                  className="text-xs px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 font-mono whitespace-nowrap"
                                >
                                  {iface}
                                </span>
                              ))}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="p-3">
                        {(() => {
                          const interfaces = parseInterfaces(vlan.untagged || vlan.current_untagged)
                          if (interfaces.length === 0) return <span className="text-sm text-muted-foreground">-</span>
                          return (
                            <div className="flex flex-wrap gap-1 max-w-[300px]">
                              {interfaces.map((iface, i) => (
                                <span
                                  key={i}
                                  className="text-xs px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 font-mono whitespace-nowrap"
                                >
                                  {iface}
                                </span>
                              ))}
                            </div>
                          )
                        })()}
                      </td>
                      <td className="p-3">
                        <span className={`text-xs px-2 py-0.5 rounded ${dynamic ? "bg-secondary text-muted-foreground" : "bg-foreground/10 text-foreground"}`}>
                          {dynamic ? "Dynamic" : "Static"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${disabled ? "text-muted-foreground" : "text-foreground"}`}>
                          {disabled ? "Disabled" : "Enabled"}
                        </span>
                      </td>
                      <td className="p-3">
                        {canManageDevices && !dynamic && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" disabled={actionLoading === vlanId}>
                                {actionLoading === vlanId ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-4 w-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              {disabled ? (
                                <DropdownMenuItem onClick={() => handleVlanAction(vlan, "enable")}>
                                  <Power className="h-4 w-4 mr-2" />
                                  Enable
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => handleVlanAction(vlan, "disable")}>
                                  <PowerOff className="h-4 w-4 mr-2" />
                                  Disable
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeletingVlan(vlan)}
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
        open={!!deletingVlan}
        onOpenChange={(open) => !open && setDeletingVlan(null)}
        deviceId={deviceId}
        resource="/interface/bridge/vlan"
        resourceId={getVlanId(deletingVlan)}
        resourceName={`VLAN ${deletingVlan?.vlan_ids || ""}`}
        resourceType="Bridge VLAN"
        onSuccess={() => {
          setDeletingVlan(null)
          fetchData(false)
        }}
      />
    </div>
  )
}
