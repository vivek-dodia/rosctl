"use client"

import { useEffect, useState, useCallback, useMemo } from "react"
import { Loader2, RefreshCw, Server, Search, X, Trash2, MoreHorizontal } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { MacAddress } from "@/components/mac-address"
import { DeleteResourceDialog } from "@/components/dialogs/delete-resource-dialog"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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

interface BridgeHostData {
  id?: string
  ".id"?: string
  _index?: string
  bridge?: string
  interface?: string
  mac_address?: string
  on_interface?: string
  vid?: string
  age?: string
  local?: string
  dynamic?: string
  external?: string
  disabled?: string
}

interface BridgeHostsSectionProps {
  deviceId: number
  refreshKey?: number
}

export function BridgeHostsSection({ deviceId, refreshKey }: BridgeHostsSectionProps) {
  const { canManageDevices } = useAuth()
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false

  const [hosts, setHosts] = useState<BridgeHostData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [filterType, setFilterType] = useState<"all" | "dynamic" | "static" | "local">("all")
  const [filterInterface, setFilterInterface] = useState<"all" | "ether" | "sfp">("all")

  // Dialog state
  const [deletingHost, setDeletingHost] = useState<BridgeHostData | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)

  // Bulk selection state (only for static entries)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkActionLoading, setBulkActionLoading] = useState(false)

  // Filter based on search query, type, and interface type
  const filteredHosts = useMemo(() => hosts.filter(host => {
    // Type filter
    if (filterType !== "all") {
      if (filterType === "dynamic" && host.dynamic !== "true") return false
      if (filterType === "static" && (host.dynamic === "true" || host.local === "true")) return false
      if (filterType === "local" && host.local !== "true") return false
    }

    // Interface type filter
    if (filterInterface !== "all") {
      const iface = (host.on_interface || host.interface || "").toLowerCase()
      if (filterInterface === "ether" && !iface.startsWith("ether")) return false
      if (filterInterface === "sfp" && !iface.startsWith("sfp")) return false
    }

    // Search filter
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      host.mac_address?.toLowerCase().includes(query) ||
      host.bridge?.toLowerCase().includes(query) ||
      host.interface?.toLowerCase().includes(query) ||
      host.on_interface?.toLowerCase().includes(query) ||
      host.vid?.toLowerCase().includes(query)
    )
  }), [hosts, filterType, filterInterface, searchQuery])

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/interface/bridge/host/print")
      if (result.success && result.data) {
        setHosts(result.data as BridgeHostData[])
        setSelectedIds(new Set())
      } else {
        setError(result.error || "Failed to fetch bridge hosts")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch bridge hosts")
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

  const isStatic = (host: BridgeHostData) => host.dynamic !== "true" && host.local !== "true"
  const isDynamic = (host: BridgeHostData) => host.dynamic === "true"
  const isLocal = (host: BridgeHostData) => host.local === "true"

  const getHostId = (host: BridgeHostData | null): string => {
    if (!host) return ""
    return host.id || host[".id"] || ""
  }

  // Selection handlers (only for static entries)
  const selectableHosts = useMemo(() => filteredHosts.filter(h => isStatic(h)), [filteredHosts])

  const toggleSelectAll = () => {
    if (selectedIds.size === selectableHosts.length) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectableHosts.map(h => getHostId(h)).filter(Boolean)))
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

  // Bulk delete
  const handleBulkDelete = async () => {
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
              resource: "/interface/bridge/host",
              action: "remove",
              resource_item_id: id,
            },
            `Remove bridge host ${id}`
          )
          successCount++
        } catch {
          failCount++
        }
      }
      setBulkActionLoading(false)
      setSelectedIds(new Set())
      if (failCount === 0) {
        toast({ description: `Staged ${successCount} host removal(s)` })
      } else {
        toast({ variant: "destructive", description: `${successCount} staged, ${failCount} failed` })
      }
    } else {
      for (const id of ids) {
        try {
          const result = await api.resourceAction(deviceId, {
            resource: "/interface/bridge/host",
            action: "remove",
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
        toast({ description: `${successCount} host(s) removed successfully` })
      } else {
        toast({ variant: "destructive", description: `${successCount} succeeded, ${failCount} failed` })
      }
    }
  }

  // Stats
  const totalHosts = hosts.length
  const dynamicHosts = useMemo(() => hosts.filter(h => isDynamic(h)).length, [hosts])
  const staticHosts = useMemo(() => hosts.filter(h => isStatic(h)).length, [hosts])
  const localHosts = useMemo(() => hosts.filter(h => isLocal(h)).length, [hosts])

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
        <h2 className="text-lg font-semibold text-foreground">Bridge Hosts (MAC Table)</h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setFilterType("all")}
          className={`bg-card rounded-lg p-3 text-left transition-all hover:bg-secondary/50 ${filterType === "all" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="text-sm text-muted-foreground">Total</div>
          <div className="text-xl font-semibold text-foreground">{totalHosts}</div>
        </button>
        <button
          onClick={() => setFilterType("dynamic")}
          className={`bg-card rounded-lg p-3 text-left transition-all hover:bg-secondary/50 ${filterType === "dynamic" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="text-sm text-muted-foreground">Dynamic</div>
          <div className="text-xl font-semibold text-foreground">{dynamicHosts}</div>
        </button>
        <button
          onClick={() => setFilterType("static")}
          className={`bg-card rounded-lg p-3 text-left transition-all hover:bg-secondary/50 ${filterType === "static" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="text-sm text-muted-foreground">Static</div>
          <div className="text-xl font-semibold text-foreground">{staticHosts}</div>
        </button>
        <button
          onClick={() => setFilterType("local")}
          className={`bg-card rounded-lg p-3 text-left transition-all hover:bg-secondary/50 ${filterType === "local" ? "ring-1 ring-foreground/20" : ""}`}
        >
          <div className="text-sm text-muted-foreground">Local</div>
          <div className="text-xl font-semibold text-foreground">{localHosts}</div>
        </button>
      </div>

      {/* Search, Interface Filter, and Bulk Actions */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by MAC, interface..."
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

        <Select value={filterInterface} onValueChange={(v) => setFilterInterface(v as "all" | "ether" | "sfp")}>
          <SelectTrigger size="sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Interfaces</SelectItem>
            <SelectItem value="ether">Ether</SelectItem>
            <SelectItem value="sfp">SFP</SelectItem>
          </SelectContent>
        </Select>

        {canManageDevices && selectedIds.size > 0 && (
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">{selectedIds.size} selected</span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleBulkDelete}
              disabled={bulkActionLoading}
              className="text-red-500 hover:text-red-600"
            >
              <Trash2 className="h-4 w-4 mr-1" />
              Remove
            </Button>
          </div>
        )}
      </div>

      {/* Hosts Table */}
      {filteredHosts.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center">
          <Server className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
          <h3 className="text-lg font-medium text-foreground mb-2">No Bridge Hosts</h3>
          <p className="text-sm text-muted-foreground">
            {searchQuery || filterType !== "all" || filterInterface !== "all" ? "No hosts match your filters" : "No MAC addresses learned yet"}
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
                        checked={selectedIds.size === selectableHosts.length && selectableHosts.length > 0}
                        onCheckedChange={toggleSelectAll}
                        disabled={selectableHosts.length === 0}
                      />
                    )}
                  </th>
                  <th className="p-3 text-left font-medium">MAC Address</th>
                  <th className="p-3 text-left font-medium">Interface</th>
                  <th className="p-3 text-left font-medium">Bridge</th>
                  <th className="p-3 text-left font-medium">VID</th>
                  <th className="p-3 text-left font-medium">Age</th>
                  <th className="p-3 text-left font-medium">Type</th>
                  <th className="p-3 text-left font-medium">{canManageDevices && "Actions"}</th>
                </tr>
              </thead>
              <tbody>
                {filteredHosts.map((host, idx) => {
                  const hostId = getHostId(host)
                  const dynamic = isDynamic(host)
                  const local = isLocal(host)
                  const staticEntry = isStatic(host)

                  return (
                    <tr
                      key={`${hostId}-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        {canManageDevices && (
                          <Checkbox
                            checked={selectedIds.has(hostId)}
                            onCheckedChange={() => toggleSelect(hostId)}
                            disabled={!staticEntry}
                          />
                        )}
                      </td>
                      <td className="p-3">
                        {host.mac_address ? (
                          <MacAddress mac={host.mac_address} className="text-sm font-medium text-foreground" />
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.on_interface || host.interface || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.bridge || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.vid || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{host.age || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-xs px-2 py-0.5 rounded ${
                          local ? "bg-blue-500/10 text-blue-500" :
                          dynamic ? "bg-secondary text-muted-foreground" :
                          "bg-foreground/10 text-foreground"
                        }`}>
                          {local ? "Local" : dynamic ? "Dynamic" : "Static"}
                        </span>
                      </td>
                      <td className="p-3">
                        {canManageDevices && staticEntry && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="sm" disabled={actionLoading === hostId}>
                                {actionLoading === hostId ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-4 w-4" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => setDeletingHost(host)}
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
        open={!!deletingHost}
        onOpenChange={(open) => !open && setDeletingHost(null)}
        deviceId={deviceId}
        resource="/interface/bridge/host"
        resourceId={getHostId(deletingHost)}
        resourceName={deletingHost?.mac_address || ""}
        resourceType="Bridge Host"
        onSuccess={() => {
          setDeletingHost(null)
          fetchData(false)
        }}
      />
    </div>
  )
}
