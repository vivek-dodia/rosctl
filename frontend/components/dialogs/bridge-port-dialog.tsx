"use client"

import { useState, useEffect } from "react"
import { Loader2, ChevronDown, ChevronRight, AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { ScrollArea } from "@/components/ui/scroll-area"
import { api } from "@/lib/api"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"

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

interface BridgePortDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  deviceId: number
  port?: BridgePortData | null
  interfaces: string[]
  bridges: string[]
  onSuccess: () => void
}

interface SectionProps {
  title: string
  defaultOpen?: boolean
  children: React.ReactNode
}

function Section({ title, defaultOpen = false, children }: SectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen)

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger className="flex items-center gap-2 w-full py-2 text-sm font-medium text-foreground hover:text-foreground/80 transition-colors">
        {isOpen ? (
          <ChevronDown className="h-4 w-4" />
        ) : (
          <ChevronRight className="h-4 w-4" />
        )}
        {title}
      </CollapsibleTrigger>
      <CollapsibleContent className="pl-6 pb-4 space-y-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}

export function BridgePortDialog({
  open,
  onOpenChange,
  deviceId,
  port,
  interfaces,
  bridges,
  onSuccess,
}: BridgePortDialogProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()
  const isEditing = !!port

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

  // Reset form when dialog opens or port changes
  useEffect(() => {
    if (open) {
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
        setHw(port.hw || "yes")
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
    }
  }, [open, port, interfaces, bridges])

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

      if (stagingEnabled && staging) {
        if (isEditing) {
          await staging.stageChange(
            {
              resource: "/interface/bridge/port",
              action: "set",
              resource_item_id: port?.id || port?.[".id"],
              data,
            },
            `Update bridge port ${iface} on ${bridge}`
          )
        } else {
          await staging.stageChange(
            {
              resource: "/interface/bridge/port",
              action: "add",
              data,
            },
            `Add ${iface} to bridge ${bridge}`
          )
        }
        toast({
          title: "Staged",
          description: `Bridge port ${isEditing ? "update" : "addition"} has been staged.`,
        })
        onSuccess()
        onOpenChange(false)
      } else {
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge/port",
          action: isEditing ? "set" : "add",
          id: isEditing ? (port?.id || port?.[".id"]) : undefined,
          data,
        })

        if (result.success) {
          toast({
            title: isEditing ? "Bridge Port Updated" : "Bridge Port Added",
            description: `${iface} has been ${isEditing ? "updated" : "added to"} ${bridge}.`,
          })
          onSuccess()
          onOpenChange(false)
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit Bridge Port" : "Add Bridge Port"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Modify bridge port settings. Changes will be applied to the device."
              : "Add an interface to a bridge with specified settings."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <ScrollArea className="flex-1 pr-4 -mr-4">
            <div className="space-y-2 pb-4">
              {/* Basic Settings - Always visible */}
              <div className="space-y-4 pb-4 border-b border-border">
                <h3 className="text-sm font-medium text-foreground">Basic Settings</h3>

                <div className="grid gap-4">
                  {/* Interface */}
                  <div className="grid gap-2">
                    <Label htmlFor="interface">Interface *</Label>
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
                  <div className="grid gap-2">
                    <Label htmlFor="bridge">Bridge *</Label>
                    <Select
                      value={bridge}
                      onValueChange={setBridge}
                      disabled={loading}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select bridge" />
                      </SelectTrigger>
                      <SelectContent>
                        {bridges.map((b) => (
                          <SelectItem key={b} value={b}>
                            {b}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Bridge to which this port belongs
                    </p>
                  </div>

                  {/* Status */}
                  <div className="grid gap-2">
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
                  <div className="grid gap-2">
                    <Label htmlFor="comment">Comment</Label>
                    <Input
                      id="comment"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Optional description"
                      disabled={loading}
                    />
                  </div>
                </div>
              </div>

              {/* STP Settings */}
              <Section title="STP / RSTP Settings" defaultOpen={false}>
                <div className="grid gap-4">
                  {/* Priority */}
                  <div className="grid gap-2">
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
                      Port priority for STP (0-240, default 128). Lower values are preferred for root port selection.
                    </p>
                  </div>

                  {/* Path Cost */}
                  <div className="grid gap-2">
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
                      STP path cost (1-200,000,000). Lower values indicate better paths.
                    </p>
                  </div>

                  {/* Internal Path Cost */}
                  <div className="grid gap-2">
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
                      Internal path cost for MSTP (1-200,000,000). Used within MSTP regions.
                    </p>
                  </div>

                  {/* Edge */}
                  <div className="grid gap-2">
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
                      Edge ports connect to end devices and skip listening/learning states. "Auto" detects automatically.
                    </p>
                  </div>

                  {/* Point-to-Point */}
                  <div className="grid gap-2">
                    <Label htmlFor="point-to-point">Point-to-Point</Label>
                    <Select value={pointToPoint} onValueChange={setPointToPoint} disabled={loading}>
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
                      Point-to-point links enable rapid transition. "Auto" detects based on duplex mode.
                    </p>
                  </div>
                </div>
              </Section>

              {/* VLAN Settings */}
              <Section title="VLAN Settings" defaultOpen={false}>
                <p className="text-xs text-muted-foreground mb-4">
                  These settings only apply when VLAN filtering is enabled on the bridge.
                </p>
                <div className="grid gap-4">
                  {/* PVID */}
                  <div className="grid gap-2">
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
                      VLAN ID assigned to untagged ingress traffic (1-4094, default 1).
                    </p>
                  </div>

                  {/* Frame Types */}
                  <div className="grid gap-2">
                    <Label htmlFor="frame-types">Frame Types</Label>
                    <Select value={frameTypes} onValueChange={setFrameTypes} disabled={loading}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="admit-all">Admit All</SelectItem>
                        <SelectItem value="admit-only-untagged-and-priority-tagged">
                          Admit Only Untagged & Priority Tagged
                        </SelectItem>
                        <SelectItem value="admit-only-vlan-tagged">Admit Only VLAN Tagged</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Controls which frame types are accepted on ingress.
                    </p>
                  </div>

                  {/* Ingress Filtering */}
                  <div className="grid gap-2">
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
                      When enabled, drops frames with VLANs not configured in the bridge VLAN table for this port.
                    </p>
                  </div>

                  {/* Tag Stacking */}
                  <div className="grid gap-2">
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
                      When enabled, treats all packets as untagged and adds PVID tag (802.1ad QinQ).
                    </p>
                  </div>
                </div>
              </Section>

              {/* Security Settings */}
              <Section title="Security Settings" defaultOpen={false}>
                <div className="grid gap-4">
                  {/* BPDU Guard */}
                  <div className="grid gap-2">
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
                      Disables port if BPDU is received. Protects against unauthorized switches. Requires manual re-enable.
                    </p>
                  </div>

                  {/* Restricted Role */}
                  <div className="grid gap-2">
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
                      Prevents port from becoming root port. Useful for ports connecting to untrusted devices.
                    </p>
                  </div>

                  {/* Restricted TCN */}
                  <div className="grid gap-2">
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
                      Restricts topology change notifications from this port. Prevents MAC table flushes.
                    </p>
                  </div>

                  {/* Trusted (DHCP Snooping) */}
                  <div className="grid gap-2">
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
                      Trusted ports are allowed to send DHCP server responses. Enable for uplinks to DHCP servers.
                    </p>
                  </div>
                </div>
              </Section>

              {/* Flooding Settings */}
              <Section title="Flooding & Learning" defaultOpen={false}>
                <div className="grid gap-4">
                  {/* Learn */}
                  <div className="grid gap-2">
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
                      Controls whether MAC addresses are learned on this port.
                    </p>
                  </div>

                  {/* Unknown Unicast Flood */}
                  <div className="grid gap-2">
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
                      Flood frames with unknown destination MAC to this port.
                    </p>
                  </div>

                  {/* Unknown Multicast Flood */}
                  <div className="grid gap-2">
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
                      Flood unknown multicast frames to this port.
                    </p>
                  </div>

                  {/* Broadcast Flood */}
                  <div className="grid gap-2">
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
                      Flood broadcast frames to this port.
                    </p>
                  </div>
                </div>
              </Section>

              {/* Multicast Settings */}
              <Section title="Multicast Settings" defaultOpen={false}>
                <p className="text-xs text-muted-foreground mb-4">
                  These settings apply when IGMP/MLD snooping is enabled on the bridge.
                </p>
                <div className="grid gap-4">
                  {/* Multicast Router */}
                  <div className="grid gap-2">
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
                      Multicast router port detection. "Permanent" always treats as router port.
                    </p>
                  </div>

                  {/* Fast Leave */}
                  <div className="grid gap-2">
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
                      Immediately stop forwarding multicast when leave message is received.
                    </p>
                  </div>
                </div>
              </Section>

              {/* Advanced Settings */}
              <Section title="Advanced Settings" defaultOpen={false}>
                <div className="grid gap-4">
                  {/* Hardware Offload */}
                  <div className="grid gap-2">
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
                      Enable hardware offloading for improved performance. Requires compatible switch chip.
                    </p>
                  </div>

                  {/* Auto Isolate */}
                  <div className="grid gap-2">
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
                      Automatically isolate port when loop is detected. Prevents network storms.
                    </p>
                  </div>

                  {/* Horizon */}
                  <div className="grid gap-2">
                    <Label htmlFor="horizon">Horizon (Split Horizon)</Label>
                    <Input
                      id="horizon"
                      value={horizon}
                      onChange={(e) => setHorizon(e.target.value)}
                      placeholder="none or 0-429496729"
                      disabled={loading}
                    />
                    <p className="text-xs text-muted-foreground">
                      Split-horizon group. Ports in the same horizon don't forward traffic between each other. Use "none" to disable.
                    </p>
                  </div>
                </div>
              </Section>
            </div>
          </ScrollArea>

          {/* Error */}
          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg mt-4">
              <AlertCircle className="h-4 w-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <DialogFooter className="mt-4 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={!canManageDevices || loading}>
              {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isEditing ? "Save Changes" : "Add Port"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
