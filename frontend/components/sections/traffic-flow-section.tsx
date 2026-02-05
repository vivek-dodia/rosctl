"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Activity, Server, Plus, Pencil, Trash2, Power, PowerOff, X } from "lucide-react"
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
import { useStagingOptional } from "@/contexts/staging-context"

interface TrafficFlowSettings {
  enabled?: string
  interfaces?: string
  cache_entries?: string
  active_flow_timeout?: string
  inactive_flow_timeout?: string
}

interface TrafficFlowTarget {
  ".id"?: string
  _index?: string
  "dst-address"?: string
  port?: string
  version?: string
  "v9-template-refresh"?: string
  "v9-template-timeout"?: string
  disabled?: string
}

interface TrafficFlowSectionProps {
  deviceId: number
  refreshKey?: number
}

export function TrafficFlowSection({ deviceId, refreshKey }: TrafficFlowSectionProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false

  const [settings, setSettings] = useState<TrafficFlowSettings | null>(null)
  const [targets, setTargets] = useState<TrafficFlowTarget[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Dialog state
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTarget, setEditingTarget] = useState<TrafficFlowTarget | null>(null)
  const [saving, setSaving] = useState(false)

  // Form state
  const [formDstAddress, setFormDstAddress] = useState("")
  const [formPort, setFormPort] = useState("2055")
  const [formVersion, setFormVersion] = useState("9")
  const [formDisabled, setFormDisabled] = useState(false)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const [settingsResult, targetsResult] = await Promise.all([
        api.executeCommand(deviceId, "/ip/traffic-flow/print"),
        api.executeCommand(deviceId, "/ip/traffic-flow/target/print")
      ])

      if (settingsResult.success && settingsResult.data) {
        const data = Array.isArray(settingsResult.data) ? settingsResult.data[0] : settingsResult.data
        setSettings(data as TrafficFlowSettings)
      }
      if (targetsResult.success && targetsResult.data) {
        setTargets(targetsResult.data as TrafficFlowTarget[])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch Traffic Flow config")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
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

  const openAddDialog = () => {
    setEditingTarget(null)
    setFormDstAddress("")
    setFormPort("2055")
    setFormVersion("9")
    setFormDisabled(false)
    setDialogOpen(true)
  }

  const openEditDialog = (target: TrafficFlowTarget) => {
    setEditingTarget(target)
    setFormDstAddress(target["dst-address"] || "")
    setFormPort(target.port || "2055")
    setFormVersion(target.version || "9")
    setFormDisabled(target.disabled === "true")
    setDialogOpen(true)
  }

  const handleSave = async () => {
    if (!formDstAddress.trim()) {
      toast({ title: "Error", description: "Destination address is required", variant: "destructive" })
      return
    }

    setSaving(true)
    try {
      const data: Record<string, string> = {
        "dst-address": formDstAddress,
        port: formPort,
        version: formVersion,
        disabled: formDisabled ? "true" : "false",
      }

      if (stagingEnabled && staging) {
        if (editingTarget?.[".id"]) {
          await staging.stageChange(
            {
              resource: "/ip/traffic-flow/target",
              action: "set",
              resource_item_id: editingTarget[".id"],
              data,
            },
            `Update traffic flow target ${formDstAddress}:${formPort}`
          )
          toast({ title: "Staged", description: "Target update staged" })
        } else {
          await staging.stageChange(
            {
              resource: "/ip/traffic-flow/target",
              action: "add",
              data,
            },
            `Add traffic flow target ${formDstAddress}:${formPort}`
          )
          toast({ title: "Staged", description: "Target addition staged" })
        }
        setDialogOpen(false)
      } else {
        if (editingTarget?.[".id"]) {
          await api.resourceAction(deviceId, {
            resource: "/ip/traffic-flow/target",
            action: "set",
            id: editingTarget[".id"],
            data,
          })
          toast({ title: "Success", description: "Target updated" })
        } else {
          await api.resourceAction(deviceId, {
            resource: "/ip/traffic-flow/target",
            action: "add",
            data,
          })
          toast({ title: "Success", description: "Target added" })
        }
        setDialogOpen(false)
        fetchData(false)
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to save target",
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (target: TrafficFlowTarget) => {
    if (!target[".id"]) return

    try {
      if (stagingEnabled && staging) {
        await staging.stageChange(
          {
            resource: "/ip/traffic-flow/target",
            action: "remove",
            resource_item_id: target[".id"],
          },
          `Remove traffic flow target ${target["dst-address"] || target[".id"]}`
        )
        toast({ title: "Staged", description: "Target removal staged" })
      } else {
        await api.resourceAction(deviceId, {
          resource: "/ip/traffic-flow/target",
          action: "remove",
          id: target[".id"],
        })
        toast({ title: "Success", description: "Target deleted" })
        fetchData(false)
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to delete target",
        variant: "destructive",
      })
    }
  }

  const handleToggle = async (target: TrafficFlowTarget) => {
    if (!target[".id"]) return

    const action = target.disabled === "true" ? "enable" : "disable"
    try {
      if (stagingEnabled && staging) {
        await staging.stageChange(
          {
            resource: "/ip/traffic-flow/target",
            action: action,
            resource_item_id: target[".id"],
          },
          `${action === "enable" ? "Enable" : "Disable"} traffic flow target ${target["dst-address"] || target[".id"]}`
        )
        toast({ title: "Staged", description: `Target ${action} staged` })
      } else {
        await api.resourceAction(deviceId, {
          resource: "/ip/traffic-flow/target",
          action: action,
          id: target[".id"],
        })
        toast({ title: "Success", description: `Target ${action}d` })
        fetchData(false)
      }
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : `Failed to ${action} target`,
        variant: "destructive",
      })
    }
  }

  const handleToggleFlow = async () => {
    try {
      const newState = settings?.enabled === "true" ? "false" : "true"
      await api.terminalExecute(deviceId, `/ip/traffic-flow/set enabled=${newState}`)
      toast({ title: "Success", description: `Traffic Flow ${newState === "true" ? "enabled" : "disabled"}` })
      fetchData(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to toggle Traffic Flow",
        variant: "destructive",
      })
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

  const isEnabled = settings?.enabled === "true"

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          Traffic Flow (NetFlow/IPFIX)
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Settings Card */}
      {settings && (
        <div className="bg-card rounded-lg p-4">
          <div className="flex items-center gap-3 mb-4">
            <div className={`p-2 rounded-lg ${isEnabled ? "bg-secondary" : "bg-secondary"}`}>
              <Activity className={`h-5 w-5 ${isEnabled ? "text-foreground" : "text-muted-foreground"}`} />
            </div>
            <div className="flex-1">
              <div className="font-medium text-foreground">Traffic Flow Export</div>
              <div className="text-sm text-muted-foreground">
                Interfaces: {settings.interfaces || "all"}
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleToggleFlow}
              className={isEnabled ? "" : ""}
            >
              {isEnabled ? (
                <>
                  <PowerOff className="h-4 w-4 mr-2" />
                  Disable
                </>
              ) : (
                <>
                  <Power className="h-4 w-4 mr-2" />
                  Enable
                </>
              )}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">Cache Entries</div>
              <div className="text-foreground font-medium">{settings.cache_entries || "4k"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Active Timeout</div>
              <div className="text-foreground font-medium">{settings.active_flow_timeout || "1m"}</div>
            </div>
            <div>
              <div className="text-muted-foreground">Inactive Timeout</div>
              <div className="text-foreground font-medium">{settings.inactive_flow_timeout || "15s"}</div>
            </div>
          </div>
        </div>
      )}

      {/* Targets Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Server className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">Flow Collectors ({targets.length})</span>
        </div>
        <Button size="sm" onClick={openAddDialog} className="bg-foreground text-background hover:bg-foreground/90">
          <Plus className="h-4 w-4 mr-2" />
          Add Target
        </Button>
      </div>

      {/* Targets Table */}
      {targets.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Server className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No Traffic Flow targets configured</p>
          <p className="text-sm mt-2">Add collectors to receive NetFlow/IPFIX data</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium">Destination</th>
                  <th className="p-4 text-left font-medium">Port</th>
                  <th className="p-4 text-left font-medium">Version</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {targets.map((target, idx) => (
                  <tr
                    key={target[".id"] || idx}
                    className={`border-b border-border last:border-0 hover:bg-secondary/50 transition-colors ${
                      target.disabled === "true" ? "opacity-60" : ""
                    }`}
                  >
                    <td className="p-4">
                      <code className="text-sm text-foreground">{target["dst-address"] || "-"}</code>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{target.port || "2055"}</span>
                    </td>
                    <td className="p-4">
                      <span className="px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                        v{target.version || "9"}
                      </span>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                        target.disabled === "true"
                          ? "bg-secondary text-muted-foreground"
                          : "bg-secondary text-foreground"
                      }`}>
                        {target.disabled === "true" ? "Disabled" : "Enabled"}
                      </span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleToggle(target)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        >
                          {target.disabled === "true" ? (
                            <Power className="h-4 w-4" />
                          ) : (
                            <PowerOff className="h-4 w-4" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditDialog(target)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDelete(target)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingTarget ? "Edit Flow Target" : "Add Flow Target"}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="dst-address" className="text-sm text-muted-foreground">
                Destination Address *
              </Label>
              <Input
                id="dst-address"
                value={formDstAddress}
                onChange={(e) => setFormDstAddress(e.target.value)}
                placeholder="192.168.1.100"
                className="bg-secondary border-0"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="port" className="text-sm text-muted-foreground">
                  Port
                </Label>
                <Input
                  id="port"
                  value={formPort}
                  onChange={(e) => setFormPort(e.target.value)}
                  placeholder="2055"
                  className="bg-secondary border-0"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="version" className="text-sm text-muted-foreground">
                  Version
                </Label>
                <Select value={formVersion} onValueChange={setFormVersion}>
                  <SelectTrigger className="bg-secondary border-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="5">NetFlow v5</SelectItem>
                    <SelectItem value="9">NetFlow v9</SelectItem>
                    <SelectItem value="ipfix">IPFIX</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="disabled"
                checked={formDisabled}
                onChange={(e) => setFormDisabled(e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              <Label htmlFor="disabled" className="text-sm text-muted-foreground cursor-pointer">
                Disabled
              </Label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving} className="bg-foreground text-background hover:bg-foreground/90">
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                editingTarget ? "Save Changes" : "Add Target"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
