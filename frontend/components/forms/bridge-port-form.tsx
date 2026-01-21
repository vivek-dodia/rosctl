"use client"

import { useState, useEffect, useMemo } from "react"
import { Loader2, AlertCircle, GitBranch } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectGroup,
  SelectLabel,
} from "@/components/ui/select"
import { api } from "@/lib/api"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional, StagedResource } from "@/contexts/staging-context"

interface BridgePortData {
  id?: string
  ".id"?: string
  interface?: string
  bridge?: string
  // STP
  priority?: string
  path_cost?: string
  internal_path_cost?: string
  edge?: string
  point_to_point?: string
  // VLAN
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  tag_stacking?: string
  // Security
  bpdu_guard?: string
  restricted_role?: string
  restricted_tcn?: string
  trusted?: string
  // Flooding
  learn?: string
  unknown_unicast_flood?: string
  unknown_multicast_flood?: string
  broadcast_flood?: string
  // Multicast
  multicast_router?: string
  fast_leave?: string
  // Advanced
  hw?: string
  auto_isolate?: string
  horizon?: string
  // Status
  disabled?: string
  comment?: string
}

interface BridgePortFormProps {
  deviceId: number
  port?: BridgePortData | null
  interfaces: string[]
  bridges: string[]
  onSuccess: () => void
  onCancel: () => void
}

export function BridgePortForm({
  deviceId,
  port,
  interfaces,
  bridges,
  onSuccess,
  onCancel,
}: BridgePortFormProps) {
  const isEditing = !!port
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false

  // Get staged bridges to show in dropdown
  const stagedBridges = useMemo((): StagedResource[] => {
    if (!staging || !stagingEnabled) return []
    return staging.getStagedResources("/interface/bridge")
  }, [staging, stagingEnabled])

  // Get staged VLANs for PVID suggestions
  const stagedVlans = useMemo((): StagedResource[] => {
    if (!staging || !stagingEnabled) return []
    return staging.getStagedResources("/interface/vlan")
  }, [staging, stagingEnabled])

  // Basic settings (required)
  const [iface, setIface] = useState("")
  const [bridge, setBridge] = useState("")

  // STP settings
  const [priority, setPriority] = useState("128")
  const [pathCost, setPathCost] = useState("10")
  const [internalPathCost, setInternalPathCost] = useState("10")
  const [edge, setEdge] = useState("auto")
  const [pointToPoint, setPointToPoint] = useState("auto")

  // VLAN settings
  const [pvid, setPvid] = useState("1")
  const [frameTypes, setFrameTypes] = useState("admit-all")
  const [ingressFiltering, setIngressFiltering] = useState("yes")
  const [tagStacking, setTagStacking] = useState("no")

  // Security settings
  const [bpduGuard, setBpduGuard] = useState("no")
  const [restrictedRole, setRestrictedRole] = useState("no")
  const [restrictedTcn, setRestrictedTcn] = useState("no")
  const [trusted, setTrusted] = useState("no")

  // Flooding settings
  const [learn, setLearn] = useState("auto")
  const [unknownUnicastFlood, setUnknownUnicastFlood] = useState("yes")
  const [unknownMulticastFlood, setUnknownMulticastFlood] = useState("yes")
  const [broadcastFlood, setBroadcastFlood] = useState("yes")

  // Multicast settings
  const [multicastRouter, setMulticastRouter] = useState("temporary-query")
  const [fastLeave, setFastLeave] = useState("no")

  // Advanced settings
  const [hw, setHw] = useState("yes")
  const [autoIsolate, setAutoIsolate] = useState("no")
  const [horizon, setHorizon] = useState("none")

  // Status
  const [disabled, setDisabled] = useState("no")
  const [comment, setComment] = useState("")

  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Initialize form when port data is available
  useEffect(() => {
    if (port) {
      // Editing - populate form with existing values
      setIface(port.interface || "")
      setBridge(port.bridge || "")
      // STP
      setPriority(port.priority || "128")
      setPathCost(port.path_cost || "10")
      setInternalPathCost(port.internal_path_cost || "10")
      setEdge(port.edge || "auto")
      setPointToPoint(port.point_to_point || "auto")
      // VLAN
      setPvid(port.pvid || "1")
      setFrameTypes(port.frame_types || "admit-all")
      setIngressFiltering(port.ingress_filtering || "yes")
      setTagStacking(port.tag_stacking || "no")
      // Security
      setBpduGuard(port.bpdu_guard || "no")
      setRestrictedRole(port.restricted_role || "no")
      setRestrictedTcn(port.restricted_tcn || "no")
      setTrusted(port.trusted || "no")
      // Flooding
      setLearn(port.learn || "auto")
      setUnknownUnicastFlood(port.unknown_unicast_flood || "yes")
      setUnknownMulticastFlood(port.unknown_multicast_flood || "yes")
      setBroadcastFlood(port.broadcast_flood || "yes")
      // Multicast
      setMulticastRouter(port.multicast_router || "temporary-query")
      setFastLeave(port.fast_leave || "no")
      // Advanced
      setHw(port.hw && port.hw !== "" ? port.hw : "yes")
      setAutoIsolate(port.auto_isolate || "no")
      setHorizon(port.horizon || "none")
      // Status
      setDisabled(port.disabled === "true" ? "yes" : "no")
      setComment(port.comment || "")
    } else {
      // Creating - reset to defaults
      setIface(interfaces[0] || "")
      setBridge(bridges[0] || "")
      // STP defaults
      setPriority("128")
      setPathCost("10")
      setInternalPathCost("10")
      setEdge("auto")
      setPointToPoint("auto")
      // VLAN defaults
      setPvid("1")
      setFrameTypes("admit-all")
      setIngressFiltering("yes")
      setTagStacking("no")
      // Security defaults
      setBpduGuard("no")
      setRestrictedRole("no")
      setRestrictedTcn("no")
      setTrusted("no")
      // Flooding defaults
      setLearn("auto")
      setUnknownUnicastFlood("yes")
      setUnknownMulticastFlood("yes")
      setBroadcastFlood("yes")
      // Multicast defaults
      setMulticastRouter("temporary-query")
      setFastLeave("no")
      // Advanced defaults
      setHw("yes")
      setAutoIsolate("no")
      setHorizon("none")
      // Status defaults
      setDisabled("no")
      setComment("")
    }
    setError(null)
  }, [port, interfaces, bridges])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validation
    if (!iface) {
      setError("Interface is required")
      return
    }
    if (!bridge) {
      setError("Bridge is required")
      return
    }

    // Validate numeric fields
    const priorityNum = parseInt(priority)
    if (isNaN(priorityNum) || priorityNum < 0 || priorityNum > 240) {
      setError("Priority must be between 0 and 240")
      return
    }

    const pathCostNum = parseInt(pathCost)
    if (isNaN(pathCostNum) || pathCostNum < 1 || pathCostNum > 200000000) {
      setError("Path cost must be between 1 and 200,000,000")
      return
    }

    const pvidNum = parseInt(pvid)
    if (isNaN(pvidNum) || pvidNum < 1 || pvidNum > 4094) {
      setError("PVID must be between 1 and 4094")
      return
    }

    if (horizon !== "none") {
      const horizonNum = parseInt(horizon)
      if (isNaN(horizonNum) || horizonNum < 0 || horizonNum > 429496729) {
        setError("Horizon must be 'none' or a number between 0 and 429496729")
        return
      }
    }

    setLoading(true)

    try {
      const data: Record<string, string> = {
        interface: iface,
        bridge: bridge,
        // STP
        priority: priority,
        path_cost: pathCost,
        internal_path_cost: internalPathCost,
        edge: edge,
        point_to_point: pointToPoint,
        // VLAN
        pvid: pvid,
        frame_types: frameTypes,
        ingress_filtering: ingressFiltering,
        tag_stacking: tagStacking,
        // Security
        bpdu_guard: bpduGuard,
        restricted_role: restrictedRole,
        restricted_tcn: restrictedTcn,
        trusted: trusted,
        // Flooding
        learn: learn,
        unknown_unicast_flood: unknownUnicastFlood,
        unknown_multicast_flood: unknownMulticastFlood,
        broadcast_flood: broadcastFlood,
        // Multicast
        multicast_router: multicastRouter,
        fast_leave: fastLeave,
        // Advanced
        hw: hw,
        auto_isolate: autoIsolate,
        // Status
        disabled: disabled === "yes" ? "true" : "false",
      }

      // Only include horizon if not "none"
      if (horizon !== "none") {
        data.horizon = horizon
      }

      // Only include comment if provided
      if (comment.trim()) {
        data.comment = comment.trim()
      }

      // Filter out any empty string values to prevent API errors
      const filteredData = Object.fromEntries(
        Object.entries(data).filter(([_, value]) => value !== "")
      )

      // Check if staging mode is enabled
      if (stagingEnabled && staging) {
        const description = isEditing
          ? `Update bridge port ${iface}`
          : `Add ${iface} to bridge ${bridge}`

        const stagedChange = await staging.stageChange(
          {
            resource: "/interface/bridge/port",
            action: isEditing ? "set" : "add",
            resource_item_id: isEditing ? (port?.id || port?.[".id"]) : undefined,
            data: filteredData,
            original_state: isEditing ? port as Record<string, any> : undefined,
            description,
          },
          description
        )

        if (stagedChange) {
          toast({
            title: "Change Staged",
            description: `${isEditing ? "Update" : "Add"} bridge port ${iface} has been added to the staging queue.`,
          })
          onSuccess()
        }
      } else {
        // Direct execution (staging disabled)
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/port",
          action: isEditing ? "set" : "add",
          id: isEditing ? (port?.id || port?.[".id"]) : undefined,
          data: filteredData,
        })

        if (result.success) {
          toast({
            title: isEditing ? "Bridge Port Updated" : "Bridge Port Added",
            description: `${iface} has been ${isEditing ? "updated" : "added to"} ${bridge}.`,
          })
          onSuccess()
        } else {
          setError(result.error || "Operation failed")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Basic Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Basic Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Interface */}
          <div className="space-y-2">
            <Label htmlFor="interface">Interface <span className="text-destructive">*</span></Label>
            <Select
              value={iface}
              onValueChange={setIface}
              disabled={loading || isEditing}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select interface" />
              </SelectTrigger>
              <SelectContent>
                {interfaces.map((i) => (
                  <SelectItem key={i} value={i}>
                    {i}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Interface to add as a bridge port
            </p>
          </div>

          {/* Bridge */}
          <div className="space-y-2">
            <Label htmlFor="bridge">Bridge <span className="text-destructive">*</span></Label>
            <Select
              value={bridge}
              onValueChange={setBridge}
              disabled={loading}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select bridge" />
              </SelectTrigger>
              <SelectContent>
                {bridges.length > 0 && (
                  <SelectGroup>
                    {stagedBridges.length > 0 && <SelectLabel>Available</SelectLabel>}
                    {bridges.map((b) => (
                      <SelectItem key={b} value={b}>
                        {b}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {stagedBridges.length > 0 && (
                  <SelectGroup>
                    <SelectLabel className="flex items-center gap-1.5">
                      <GitBranch className="h-3 w-3" />
                      Staged
                    </SelectLabel>
                    {stagedBridges.map((sb) => (
                      <SelectItem key={`staged-${sb.id}`} value={sb.name}>
                        <span className="flex items-center gap-1.5">
                          {sb.name}
                          <span className="text-xs text-muted-foreground">(staged)</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Bridge to which this port belongs
              {stagedBridges.length > 0 && " (includes staged bridges)"}
            </p>
          </div>

          {/* Status */}
          <div className="space-y-2">
            <Label htmlFor="disabled">Status</Label>
            <Select value={disabled} onValueChange={setDisabled} disabled={loading}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="no">Enabled</SelectItem>
                <SelectItem value="yes">Disabled</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Comment */}
          <div className="space-y-2">
            <Label htmlFor="comment">Comment</Label>
            <Input
              id="comment"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional description"
              disabled={loading}
            />
          </div>
        </CardContent>
      </Card>

      {/* STP Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">STP / RSTP Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Priority */}
            <div className="space-y-2">
              <Label htmlFor="priority">Port Priority</Label>
              <Input
                id="priority"
                type="number"
                min={0}
                max={240}
                step={16}
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                STP priority (0-240, default 128)
              </p>
            </div>

            {/* Path Cost */}
            <div className="space-y-2">
              <Label htmlFor="path-cost">Path Cost</Label>
              <Input
                id="path-cost"
                type="number"
                min={1}
                max={200000000}
                value={pathCost}
                onChange={(e) => setPathCost(e.target.value)}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                STP path cost (1-200,000,000)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Internal Path Cost */}
            <div className="space-y-2">
              <Label htmlFor="internal-path-cost">Internal Path Cost</Label>
              <Input
                id="internal-path-cost"
                type="number"
                min={1}
                max={200000000}
                value={internalPathCost}
                onChange={(e) => setInternalPathCost(e.target.value)}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                MSTP internal path cost
              </p>
            </div>

            {/* Edge */}
            <div className="space-y-2">
              <Label htmlFor="edge">Edge Port</Label>
              <Select value={edge} onValueChange={setEdge} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="yes-discover">Yes Discover</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Edge ports skip listening/learning states
              </p>
            </div>
          </div>

          {/* Point-to-Point */}
          <div className="space-y-2">
            <Label htmlFor="point-to-point">Point-to-Point</Label>
            <Select value={pointToPoint} onValueChange={setPointToPoint} disabled={loading}>
              <SelectTrigger className="w-full sm:w-[280px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto</SelectItem>
                <SelectItem value="yes">Yes</SelectItem>
                <SelectItem value="no">No</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Point-to-point links enable rapid transition
            </p>
          </div>
        </CardContent>
      </Card>

      {/* VLAN Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">VLAN Settings</CardTitle>
          <CardDescription>
            These settings only apply when VLAN filtering is enabled on the bridge.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* PVID */}
            <div className="space-y-2">
              <Label htmlFor="pvid">PVID (Port VLAN ID)</Label>
              <Input
                id="pvid"
                type="number"
                min={1}
                max={4094}
                value={pvid}
                onChange={(e) => setPvid(e.target.value)}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                VLAN ID for untagged traffic (1-4094)
              </p>
              {stagedVlans.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-muted-foreground flex items-center gap-1">
                    <GitBranch className="h-3 w-3" />
                    Staged VLANs:
                  </span>
                  {stagedVlans.map((sv) => {
                    const vlanId = sv.data.vlan_id as number | undefined
                    if (!vlanId) return null
                    return (
                      <button
                        key={sv.id}
                        type="button"
                        className="px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 transition-colors"
                        onClick={() => setPvid(String(vlanId))}
                        disabled={loading}
                      >
                        {vlanId}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Frame Types */}
            <div className="space-y-2">
              <Label htmlFor="frame-types">Frame Types</Label>
              <Select value={frameTypes} onValueChange={setFrameTypes} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="admit-all">Admit All</SelectItem>
                  <SelectItem value="admit-only-untagged-and-priority-tagged">
                    Admit Only Untagged
                  </SelectItem>
                  <SelectItem value="admit-only-vlan-tagged">Admit Only VLAN Tagged</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Frame types accepted on ingress
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Ingress Filtering */}
            <div className="space-y-2">
              <Label htmlFor="ingress-filtering">Ingress Filtering</Label>
              <Select value={ingressFiltering} onValueChange={setIngressFiltering} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Drop frames with unconfigured VLANs
              </p>
            </div>

            {/* Tag Stacking */}
            <div className="space-y-2">
              <Label htmlFor="tag-stacking">Tag Stacking (QinQ)</Label>
              <Select value={tagStacking} onValueChange={setTagStacking} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Enable 802.1ad QinQ tag stacking
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Security Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Security Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* BPDU Guard */}
            <div className="space-y-2">
              <Label htmlFor="bpdu-guard">BPDU Guard</Label>
              <Select value={bpduGuard} onValueChange={setBpduGuard} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Disable port if BPDU is received
              </p>
            </div>

            {/* Restricted Role */}
            <div className="space-y-2">
              <Label htmlFor="restricted-role">Restricted Role</Label>
              <Select value={restrictedRole} onValueChange={setRestrictedRole} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Prevent port from becoming root
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Restricted TCN */}
            <div className="space-y-2">
              <Label htmlFor="restricted-tcn">Restricted TCN</Label>
              <Select value={restrictedTcn} onValueChange={setRestrictedTcn} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Restrict topology change notifications
              </p>
            </div>

            {/* Trusted (DHCP Snooping) */}
            <div className="space-y-2">
              <Label htmlFor="trusted">DHCP Snooping Trusted</Label>
              <Select value={trusted} onValueChange={setTrusted} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No (Untrusted)</SelectItem>
                  <SelectItem value="yes">Yes (Trusted)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Allow DHCP server responses
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Flooding & Learning */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Flooding & Learning</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Learn */}
            <div className="space-y-2">
              <Label htmlFor="learn">MAC Learning</Label>
              <Select value={learn} onValueChange={setLearn} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Learn MAC addresses on this port
              </p>
            </div>

            {/* Unknown Unicast Flood */}
            <div className="space-y-2">
              <Label htmlFor="unknown-unicast-flood">Unknown Unicast Flood</Label>
              <Select value={unknownUnicastFlood} onValueChange={setUnknownUnicastFlood} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Flood unknown unicast to this port
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Unknown Multicast Flood */}
            <div className="space-y-2">
              <Label htmlFor="unknown-multicast-flood">Unknown Multicast Flood</Label>
              <Select value={unknownMulticastFlood} onValueChange={setUnknownMulticastFlood} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Flood unknown multicast to this port
              </p>
            </div>

            {/* Broadcast Flood */}
            <div className="space-y-2">
              <Label htmlFor="broadcast-flood">Broadcast Flood</Label>
              <Select value={broadcastFlood} onValueChange={setBroadcastFlood} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Flood broadcast to this port
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Multicast Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Multicast Settings</CardTitle>
          <CardDescription>
            These settings apply when IGMP/MLD snooping is enabled on the bridge.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Multicast Router */}
            <div className="space-y-2">
              <Label htmlFor="multicast-router">Multicast Router</Label>
              <Select value={multicastRouter} onValueChange={setMulticastRouter} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="temporary-query">Temporary Query</SelectItem>
                  <SelectItem value="permanent">Permanent</SelectItem>
                  <SelectItem value="disabled">Disabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Multicast router port detection
              </p>
            </div>

            {/* Fast Leave */}
            <div className="space-y-2">
              <Label htmlFor="fast-leave">IGMP/MLD Fast Leave</Label>
              <Select value={fastLeave} onValueChange={setFastLeave} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Immediately stop multicast on leave
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Advanced Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Advanced Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Hardware Offload */}
            <div className="space-y-2">
              <Label htmlFor="hw">Hardware Offload</Label>
              <Select value={hw} onValueChange={setHw} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Enable hardware offloading
              </p>
            </div>

            {/* Auto Isolate */}
            <div className="space-y-2">
              <Label htmlFor="auto-isolate">Auto Isolate</Label>
              <Select value={autoIsolate} onValueChange={setAutoIsolate} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">No</SelectItem>
                  <SelectItem value="yes">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Auto-isolate on loop detection
              </p>
            </div>
          </div>

          {/* Horizon */}
          <div className="space-y-2">
            <Label htmlFor="horizon">Horizon (Split Horizon)</Label>
            <Input
              id="horizon"
              value={horizon}
              onChange={(e) => setHorizon(e.target.value)}
              placeholder="none or 0-429496729"
              disabled={loading}
              className="w-full sm:w-[280px]"
            />
            <p className="text-xs text-muted-foreground">
              Split-horizon group. Ports in the same horizon don&apos;t forward traffic between each other.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
          <AlertCircle className="h-4 w-4 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-end gap-3 pt-2">
        {stagingEnabled && (
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground mr-auto">
            <GitBranch className="h-4 w-4" />
            <span>Staging mode enabled</span>
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={loading}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          {stagingEnabled ? (
            <>
              <GitBranch className="h-4 w-4 mr-2" />
              {isEditing ? "Stage Changes" : "Stage Port"}
            </>
          ) : (
            isEditing ? "Save Changes" : "Add Port"
          )}
        </Button>
      </div>
    </form>
  )
}
