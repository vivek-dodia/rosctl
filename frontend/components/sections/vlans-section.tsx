"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Layers, Search, X, Plus, Pencil, Trash2, Power, PowerOff, MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { VlanDialog } from "@/components/dialogs/vlan-dialog"
import { DeleteResourceDialog } from "@/components/dialogs/delete-resource-dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

interface VlanInterface {
  id?: string        // RouterOS ID (e.g., "*1E") - API returns as "id" not ".id"
  ".id"?: string     // Alternative key format (legacy)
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
  const [vlans, setVlans] = useState<VlanInterface[]>([])
  const [interfaces, setInterfaces] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Dialog state
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [editingVlan, setEditingVlan] = useState<VlanInterface | null>(null)
  const [deletingVlan, setDeletingVlan] = useState<VlanInterface | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Filter vlans based on search query
  const filteredVlans = vlans.filter(vlan => {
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
      // Fetch VLANs and available interfaces in parallel
      const [vlansResult, interfacesResult] = await Promise.all([
        api.executeCommand(deviceId, "/interface/vlan/print"),
        api.executeCommand(deviceId, "/interface/print")
      ])

      if (vlansResult.success && vlansResult.data) {
        setVlans(vlansResult.data as VlanInterface[])
      } else {
        setError(vlansResult.error || "Failed to fetch VLANs")
      }

      // Extract interface names for the parent interface dropdown
      if (interfacesResult.success && interfacesResult.data) {
        const ifaceNames = interfacesResult.data
          .map((iface: any) => iface.name)
          .filter((name: string) => name && !name.startsWith("vlan"))  // Exclude VLAN interfaces
          .sort()
        setInterfaces(ifaceNames)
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

  // Respond to manual refresh from header
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchData(false)
    }
  }, [refreshKey, fetchData])

  const isRunning = (vlan: VlanInterface) => vlan.running === "true"
  const isDisabled = (vlan: VlanInterface) => vlan.disabled === "true"

  // Helper to get the ID from a VLAN (handles different key formats)
  const getVlanId = (vlan: VlanInterface | null): string => {
    if (!vlan) return ""
    // Try different possible key names for the ID (API returns "id", not ".id")
    return vlan.id || vlan[".id"] || ""
  }

  const handleToggleDisabled = async (vlan: VlanInterface) => {
    const vlanId = getVlanId(vlan)
    if (!vlanId) return

    setActionLoading(vlanId)
    try {
      const result = await api.resourceAction(deviceId, {
        resource: "/interface/vlan",
        action: isDisabled(vlan) ? "enable" : "disable",
        id: vlanId,
      })

      if (result.success) {
        // Refresh the list
        fetchData(false)
      } else {
        setError(result.error || "Failed to toggle VLAN status")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to toggle VLAN status")
    } finally {
      setActionLoading(null)
    }
  }

  const handleEdit = (vlan: VlanInterface) => {
    setEditingVlan(vlan)
  }

  const handleDelete = (vlan: VlanInterface) => {
    setDeletingVlan(vlan)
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
        </div>

        <Button onClick={() => setIsAddDialogOpen(true)} size="sm">
          <Plus className="h-4 w-4 mr-2" />
          Add VLAN
        </Button>
      </div>

      {filteredVlans.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Layers className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>{searchQuery ? `No VLANs match "${searchQuery}"` : "No VLAN interfaces configured"}</p>
          {!searchQuery && (
            <>
              <p className="text-sm mt-2">VLANs allow network segmentation on a single physical interface</p>
              <Button onClick={() => setIsAddDialogOpen(true)} size="sm" className="mt-4">
                <Plus className="h-4 w-4 mr-2" />
                Create First VLAN
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">VLAN ID</th>
                  <th className="p-4 text-left font-medium">Interface</th>
                  <th className="p-4 text-left font-medium">MTU</th>
                  <th className="p-4 text-left font-medium">ARP</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-left font-medium">Comment</th>
                  <th className="p-4 text-right font-medium w-20">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVlans.map((vlan, idx) => (
                  <tr
                    key={vlan.id || `${vlan.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isDisabled(vlan) ? "opacity-50" : ""
                    }`}
                  >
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
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 w-8 p-0"
                            disabled={actionLoading === vlan.id}
                          >
                            {actionLoading === vlan.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <MoreHorizontal className="h-4 w-4" />
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => handleEdit(vlan)}>
                            <Pencil className="h-4 w-4 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => handleToggleDisabled(vlan)}>
                            {isDisabled(vlan) ? (
                              <>
                                <Power className="h-4 w-4 mr-2" />
                                Enable
                              </>
                            ) : (
                              <>
                                <PowerOff className="h-4 w-4 mr-2" />
                                Disable
                              </>
                            )}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => handleDelete(vlan)}
                            className="text-destructive focus:text-destructive"
                          >
                            <Trash2 className="h-4 w-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add VLAN Dialog */}
      <VlanDialog
        open={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        deviceId={deviceId}
        vlan={null}
        interfaces={interfaces}
        onSuccess={() => fetchData(false)}
      />

      {/* Edit VLAN Dialog */}
      <VlanDialog
        open={!!editingVlan}
        onOpenChange={(open) => !open && setEditingVlan(null)}
        deviceId={deviceId}
        vlan={editingVlan}
        interfaces={interfaces}
        onSuccess={() => fetchData(false)}
      />

      {/* Delete VLAN Dialog */}
      <DeleteResourceDialog
        open={!!deletingVlan}
        onOpenChange={(open) => !open && setDeletingVlan(null)}
        deviceId={deviceId}
        resource="/interface/vlan"
        resourceId={getVlanId(deletingVlan)}
        resourceName={deletingVlan?.name || "this VLAN"}
        resourceType="VLAN"
        onSuccess={() => fetchData(false)}
      />
    </div>
  )
}
