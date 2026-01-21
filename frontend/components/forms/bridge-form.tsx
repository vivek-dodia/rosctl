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
} from "@/components/ui/select"
import { api } from "@/lib/api"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional, StagedResource } from "@/contexts/staging-context"

interface BridgeData {
  id?: string
  ".id"?: string
  name?: string
  mtu?: string
  arp?: string
  admin_mac?: string
  auto_mac?: string
  protocol_mode?: string
  priority?: string
  max_message_age?: string
  forward_delay?: string
  transmit_hold_count?: string
  ageing_time?: string
  vlan_filtering?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  ether_type?: string
  fast_forward?: string
  igmp_snooping?: string
  dhcp_snooping?: string
  disabled?: string
  comment?: string
}

interface BridgeFormProps {
  deviceId: number
  bridge?: BridgeData | null
  onSuccess: () => void
  onCancel: () => void
}

export function BridgeForm({
  deviceId,
  bridge,
  onSuccess,
  onCancel,
}: BridgeFormProps) {
  const isEditing = !!bridge
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false

  // Get staged VLANs for PVID suggestions
  const stagedVlans = useMemo((): StagedResource[] => {
    if (!staging || !stagingEnabled) return []
    return staging.getStagedResources("/interface/vlan")
  }, [staging, stagingEnabled])

  // Basic settings
  const [name, setName] = useState("")
  const [mtu, setMtu] = useState("auto")
  const [arp, setArp] = useState("enabled")
  const [adminMac, setAdminMac] = useState("")
  const [autoMac, setAutoMac] = useState("yes")
  const [disabled, setDisabled] = useState("no")
  const [comment, setComment] = useState("")

  // STP settings
  const [protocolMode, setProtocolMode] = useState("rstp")
  const [priority, setPriority] = useState("32768")
  const [maxMessageAge, setMaxMessageAge] = useState("20s")
  const [forwardDelay, setForwardDelay] = useState("15s")
  const [transmitHoldCount, setTransmitHoldCount] = useState("6")
  const [ageingTime, setAgeingTime] = useState("5m")

  // VLAN settings
  const [vlanFiltering, setVlanFiltering] = useState("no")
  const [pvid, setPvid] = useState("1")
  const [frameTypes, setFrameTypes] = useState("admit-all")
  const [ingressFiltering, setIngressFiltering] = useState("no")
  const [etherType, setEtherType] = useState("0x8100")

  // Advanced settings
  const [fastForward, setFastForward] = useState("yes")
  const [igmpSnooping, setIgmpSnooping] = useState("no")
  const [dhcpSnooping, setDhcpSnooping] = useState("no")

  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Initialize form when bridge data is available
  useEffect(() => {
    if (bridge) {
      setName(bridge.name || "")
      setMtu(bridge.mtu || "auto")
      setArp(bridge.arp || "enabled")
      setAdminMac(bridge.admin_mac || "")
      setAutoMac(bridge.auto_mac || "yes")
      setDisabled(bridge.disabled === "true" ? "yes" : "no")
      setComment(bridge.comment || "")
      // STP
      setProtocolMode(bridge.protocol_mode || "rstp")
      setPriority(bridge.priority || "32768")
      setMaxMessageAge(bridge.max_message_age || "20s")
      setForwardDelay(bridge.forward_delay || "15s")
      setTransmitHoldCount(bridge.transmit_hold_count || "6")
      setAgeingTime(bridge.ageing_time || "5m")
      // VLAN
      setVlanFiltering(bridge.vlan_filtering || "no")
      setPvid(bridge.pvid || "1")
      setFrameTypes(bridge.frame_types || "admit-all")
      setIngressFiltering(bridge.ingress_filtering || "no")
      setEtherType(bridge.ether_type || "0x8100")
      // Advanced
      setFastForward(bridge.fast_forward || "yes")
      setIgmpSnooping(bridge.igmp_snooping || "no")
      setDhcpSnooping(bridge.dhcp_snooping || "no")
    } else {
      // Creating - reset to defaults
      setName("")
      setMtu("auto")
      setArp("enabled")
      setAdminMac("")
      setAutoMac("yes")
      setDisabled("no")
      setComment("")
      setProtocolMode("rstp")
      setPriority("32768")
      setMaxMessageAge("20s")
      setForwardDelay("15s")
      setTransmitHoldCount("6")
      setAgeingTime("5m")
      setVlanFiltering("no")
      setPvid("1")
      setFrameTypes("admit-all")
      setIngressFiltering("no")
      setEtherType("0x8100")
      setFastForward("yes")
      setIgmpSnooping("no")
      setDhcpSnooping("no")
    }
    setError(null)
  }, [bridge])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validation
    if (!name.trim()) {
      setError("Bridge name is required")
      return
    }

    // Validate priority (must be multiple of 4096, 0-61440)
    const priorityNum = parseInt(priority)
    if (isNaN(priorityNum) || priorityNum < 0 || priorityNum > 61440 || priorityNum % 4096 !== 0) {
      setError("Priority must be a multiple of 4096 between 0 and 61440")
      return
    }

    // Validate PVID
    const pvidNum = parseInt(pvid)
    if (isNaN(pvidNum) || pvidNum < 1 || pvidNum > 4094) {
      setError("PVID must be between 1 and 4094")
      return
    }

    setLoading(true)

    try {
      const data: Record<string, string> = {
        name: name.trim(),
        arp: arp,
        auto_mac: autoMac,
        // STP
        protocol_mode: protocolMode,
        priority: priority,
        max_message_age: maxMessageAge,
        forward_delay: forwardDelay,
        transmit_hold_count: transmitHoldCount,
        ageing_time: ageingTime,
        // VLAN
        vlan_filtering: vlanFiltering,
        pvid: pvid,
        frame_types: frameTypes,
        ingress_filtering: ingressFiltering,
        ether_type: etherType,
        // Advanced
        fast_forward: fastForward,
        igmp_snooping: igmpSnooping,
        dhcp_snooping: dhcpSnooping,
        // Status
        disabled: disabled === "yes" ? "true" : "false",
      }

      // Only include mtu if not auto
      if (mtu !== "auto") {
        data.mtu = mtu
      }

      // Only include admin-mac if provided and auto-mac is disabled
      if (adminMac.trim() && autoMac === "no") {
        data.admin_mac = adminMac.trim()
      }

      // Only include comment if provided
      if (comment.trim()) {
        data.comment = comment.trim()
      }

      // Check if staging mode is enabled
      if (stagingEnabled && staging) {
        const description = isEditing
          ? `Update bridge ${name}`
          : `Create bridge ${name}`

        const stagedChange = await staging.stageChange(
          {
            resource: "/interface/bridge",
            action: isEditing ? "set" : "add",
            resource_item_id: isEditing ? (bridge?.id || bridge?.[".id"]) : undefined,
            data,
            original_state: isEditing ? bridge as Record<string, any> : undefined,
            description,
          },
          description
        )

        if (stagedChange) {
          toast({
            title: "Change Staged",
            description: `${isEditing ? "Update" : "Create"} bridge ${name} has been added to the staging queue.`,
          })
          onSuccess()
        }
      } else {
        // Direct execution (staging disabled)
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/bridge",
          action: isEditing ? "set" : "add",
          id: isEditing ? (bridge?.id || bridge?.[".id"]) : undefined,
          data,
        })

        if (result.success) {
          toast({
            title: isEditing ? "Bridge Updated" : "Bridge Created",
            description: `${name} has been ${isEditing ? "updated" : "created"} successfully.`,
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Name */}
            <div className="space-y-2">
              <Label htmlFor="name">Name <span className="text-destructive">*</span></Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="bridge1"
                disabled={loading}
              />
            </div>

            {/* MTU */}
            <div className="space-y-2">
              <Label htmlFor="mtu">MTU</Label>
              <Input
                id="mtu"
                value={mtu}
                onChange={(e) => setMtu(e.target.value)}
                placeholder="auto or 1500"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Use &quot;auto&quot; or specify a value (68-65535)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* ARP */}
            <div className="space-y-2">
              <Label htmlFor="arp">ARP Mode</Label>
              <Select value={arp} onValueChange={setArp} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="enabled">Enabled</SelectItem>
                  <SelectItem value="disabled">Disabled</SelectItem>
                  <SelectItem value="proxy-arp">Proxy ARP</SelectItem>
                  <SelectItem value="reply-only">Reply Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Auto MAC */}
            <div className="space-y-2">
              <Label htmlFor="auto-mac">Auto MAC</Label>
              <Select value={autoMac} onValueChange={setAutoMac} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Automatically assign MAC from first port
              </p>
            </div>
          </div>

          {/* Admin MAC (only if auto-mac is disabled) */}
          {autoMac === "no" && (
            <div className="space-y-2">
              <Label htmlFor="admin-mac">Admin MAC Address</Label>
              <Input
                id="admin-mac"
                value={adminMac}
                onChange={(e) => setAdminMac(e.target.value)}
                placeholder="00:00:00:00:00:00"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Static MAC address for the bridge
              </p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
          <CardDescription>
            Spanning Tree Protocol settings for loop prevention.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Protocol Mode */}
            <div className="space-y-2">
              <Label htmlFor="protocol-mode">Protocol Mode</Label>
              <Select value={protocolMode} onValueChange={setProtocolMode} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None (STP Disabled)</SelectItem>
                  <SelectItem value="stp">STP</SelectItem>
                  <SelectItem value="rstp">RSTP (Recommended)</SelectItem>
                  <SelectItem value="mstp">MSTP</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                RSTP provides faster convergence than STP
              </p>
            </div>

            {/* Priority */}
            <div className="space-y-2">
              <Label htmlFor="priority">Bridge Priority</Label>
              <Select value={priority} onValueChange={setPriority} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0 (Highest)</SelectItem>
                  <SelectItem value="4096">4096</SelectItem>
                  <SelectItem value="8192">8192</SelectItem>
                  <SelectItem value="12288">12288</SelectItem>
                  <SelectItem value="16384">16384</SelectItem>
                  <SelectItem value="20480">20480</SelectItem>
                  <SelectItem value="24576">24576</SelectItem>
                  <SelectItem value="28672">28672</SelectItem>
                  <SelectItem value="32768">32768 (Default)</SelectItem>
                  <SelectItem value="36864">36864</SelectItem>
                  <SelectItem value="40960">40960</SelectItem>
                  <SelectItem value="45056">45056</SelectItem>
                  <SelectItem value="49152">49152</SelectItem>
                  <SelectItem value="53248">53248</SelectItem>
                  <SelectItem value="57344">57344</SelectItem>
                  <SelectItem value="61440">61440 (Lowest)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Lower values have higher priority for root bridge election
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Max Message Age */}
            <div className="space-y-2">
              <Label htmlFor="max-message-age">Max Message Age</Label>
              <Input
                id="max-message-age"
                value={maxMessageAge}
                onChange={(e) => setMaxMessageAge(e.target.value)}
                placeholder="20s"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Time before BPDU is considered stale (6s-40s)
              </p>
            </div>

            {/* Forward Delay */}
            <div className="space-y-2">
              <Label htmlFor="forward-delay">Forward Delay</Label>
              <Input
                id="forward-delay"
                value={forwardDelay}
                onChange={(e) => setForwardDelay(e.target.value)}
                placeholder="15s"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Time in listening/learning states (4s-30s)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Transmit Hold Count */}
            <div className="space-y-2">
              <Label htmlFor="transmit-hold-count">Transmit Hold Count</Label>
              <Input
                id="transmit-hold-count"
                type="number"
                min={1}
                max={10}
                value={transmitHoldCount}
                onChange={(e) => setTransmitHoldCount(e.target.value)}
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Max BPDUs per second (1-10)
              </p>
            </div>

            {/* Ageing Time */}
            <div className="space-y-2">
              <Label htmlFor="ageing-time">MAC Ageing Time</Label>
              <Input
                id="ageing-time"
                value={ageingTime}
                onChange={(e) => setAgeingTime(e.target.value)}
                placeholder="5m"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">
                Time before MAC entries expire (10s-1d)
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* VLAN Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">VLAN Settings</CardTitle>
          <CardDescription>
            Enable VLAN filtering for 802.1Q tagged traffic handling.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* VLAN Filtering */}
            <div className="space-y-2">
              <Label htmlFor="vlan-filtering">VLAN Filtering</Label>
              <Select value={vlanFiltering} onValueChange={setVlanFiltering} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">Disabled</SelectItem>
                  <SelectItem value="yes">Enabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Enable 802.1Q VLAN filtering on bridge
              </p>
            </div>

            {/* EtherType */}
            <div className="space-y-2">
              <Label htmlFor="ether-type">EtherType</Label>
              <Select value={etherType} onValueChange={setEtherType} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0x8100">0x8100 (802.1Q)</SelectItem>
                  <SelectItem value="0x88a8">0x88a8 (802.1ad QinQ)</SelectItem>
                  <SelectItem value="0x9100">0x9100 (Legacy QinQ)</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                VLAN tag protocol identifier
              </p>
            </div>
          </div>

          {vlanFiltering === "yes" && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* PVID */}
                <div className="space-y-2">
                  <Label htmlFor="pvid">PVID (Bridge VLAN ID)</Label>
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
                    Default VLAN for the bridge interface (1-4094)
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
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="ingress-filtering">Ingress Filtering</Label>
                <Select value={ingressFiltering} onValueChange={setIngressFiltering} disabled={loading}>
                  <SelectTrigger className="w-full sm:w-[280px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="no">No</SelectItem>
                    <SelectItem value="yes">Yes</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Drop frames with VLANs not in the bridge VLAN table
                </p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Advanced Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Advanced Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Fast Forward */}
            <div className="space-y-2">
              <Label htmlFor="fast-forward">Fast Forward</Label>
              <Select value={fastForward} onValueChange={setFastForward} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="yes">Yes</SelectItem>
                  <SelectItem value="no">No</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Enable fast path forwarding
              </p>
            </div>

            {/* IGMP Snooping */}
            <div className="space-y-2">
              <Label htmlFor="igmp-snooping">IGMP Snooping</Label>
              <Select value={igmpSnooping} onValueChange={setIgmpSnooping} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">Disabled</SelectItem>
                  <SelectItem value="yes">Enabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Optimize multicast traffic
              </p>
            </div>

            {/* DHCP Snooping */}
            <div className="space-y-2">
              <Label htmlFor="dhcp-snooping">DHCP Snooping</Label>
              <Select value={dhcpSnooping} onValueChange={setDhcpSnooping} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">Disabled</SelectItem>
                  <SelectItem value="yes">Enabled</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Prevent rogue DHCP servers
              </p>
            </div>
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
              {isEditing ? "Stage Changes" : "Stage Bridge"}
            </>
          ) : (
            isEditing ? "Save Changes" : "Create Bridge"
          )}
        </Button>
      </div>
    </form>
  )
}
