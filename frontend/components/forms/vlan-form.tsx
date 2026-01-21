"use client"

import { useState, useEffect, useMemo } from "react"
import { Loader2, AlertCircle, GitBranch } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Checkbox } from "@/components/ui/checkbox"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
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

interface VlanData {
  id?: string
  ".id"?: string
  name?: string
  vlan_id?: string
  interface?: string
  mtu?: string
  use_service_tag?: string
  arp?: string
  disabled?: string
  comment?: string
}

interface VlanFormProps {
  deviceId: number
  vlan?: VlanData | null
  interfaces: string[]
  onSuccess: () => void
  onCancel: () => void
}

export function VlanForm({
  deviceId,
  vlan,
  interfaces,
  onSuccess,
  onCancel,
}: VlanFormProps) {
  const isEditing = !!vlan
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false

  // Get staged bridges to show as possible parent interfaces
  const stagedBridges = useMemo((): StagedResource[] => {
    if (!staging || !stagingEnabled) return []
    return staging.getStagedResources("/interface/bridge")
  }, [staging, stagingEnabled])

  // Form state
  const [name, setName] = useState("")
  const [vlanId, setVlanId] = useState("")
  const [parentInterface, setParentInterface] = useState("")
  const [mtu, setMtu] = useState("1500")
  const [useServiceTag, setUseServiceTag] = useState(false)
  const [arp, setArp] = useState("enabled")
  const [disabled, setDisabled] = useState(false)
  const [comment, setComment] = useState("")

  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Initialize form when vlan data is available
  useEffect(() => {
    if (vlan) {
      setName(vlan.name || "")
      setVlanId(vlan.vlan_id || "")
      setParentInterface(vlan.interface || "")
      setMtu(vlan.mtu || "1500")
      setUseServiceTag(vlan.use_service_tag === "true")
      setArp(vlan.arp || "enabled")
      setDisabled(vlan.disabled === "true")
      setComment(vlan.comment || "")
    } else {
      setName("")
      setVlanId("")
      setParentInterface(interfaces[0] || "")
      setMtu("1500")
      setUseServiceTag(false)
      setArp("enabled")
      setDisabled(false)
      setComment("")
    }
    setError(null)
  }, [vlan, interfaces])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    // Validation
    if (!name.trim()) {
      setError("Name is required")
      return
    }
    if (!vlanId.trim() || isNaN(parseInt(vlanId)) || parseInt(vlanId) < 1 || parseInt(vlanId) > 4094) {
      setError("VLAN ID must be between 1 and 4094")
      return
    }
    if (!parentInterface) {
      setError("Parent interface is required")
      return
    }

    setLoading(true)

    try {
      const data: Record<string, any> = {
        name: name.trim(),
        vlan_id: vlanId.trim(),
        interface: parentInterface,
      }

      // Only include optional fields if they differ from defaults
      if (mtu.trim() !== "1500") data.mtu = mtu.trim()
      if (useServiceTag) data.use_service_tag = "true"
      if (arp !== "enabled") data.arp = arp
      if (disabled) data.disabled = "true"
      if (comment.trim()) data.comment = comment.trim()

      // For editing, always send all fields
      if (isEditing) {
        data.mtu = mtu.trim()
        data.use_service_tag = useServiceTag ? "true" : "false"
        data.arp = arp
        data.disabled = disabled ? "true" : "false"
      }

      // Check if staging mode is enabled
      if (stagingEnabled && staging) {
        const description = isEditing
          ? `Update VLAN ${name} (ID ${vlanId})`
          : `Create VLAN ${name} (ID ${vlanId}) on ${parentInterface}`

        const stagedChange = await staging.stageChange(
          {
            resource: "/interface/vlan",
            action: isEditing ? "set" : "add",
            resource_item_id: isEditing ? (vlan?.id || vlan?.[".id"]) : undefined,
            data,
            original_state: isEditing ? vlan as Record<string, any> : undefined,
            description,
          },
          description
        )

        if (stagedChange) {
          toast({
            title: "Change Staged",
            description: `${isEditing ? "Update" : "Create"} VLAN ${name} has been added to the staging queue.`,
          })
          onSuccess()
        }
      } else {
        // Direct execution (staging disabled)
        const result = await api.resourceAction(deviceId, {
          resource: "/interface/vlan",
          action: isEditing ? "set" : "add",
          id: isEditing ? (vlan?.id || vlan?.[".id"]) : undefined,
          data,
        })

        if (result.success) {
          toast({
            title: isEditing ? "VLAN Updated" : "VLAN Created",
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
      <Card>
        <CardHeader>
          <CardTitle className="text-base">VLAN Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Primary Settings - 2 column grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">
                Name <span className="text-destructive">*</span>
              </Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="vlan100"
                disabled={loading}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="vlan-id">
                VLAN ID <span className="text-destructive">*</span>
              </Label>
              <Input
                id="vlan-id"
                type="number"
                min={1}
                max={4094}
                value={vlanId}
                onChange={(e) => setVlanId(e.target.value)}
                placeholder="100"
                disabled={loading}
              />
            </div>
          </div>

          {/* Parent Interface - Full width */}
          <div className="space-y-2">
            <Label htmlFor="interface">
              Parent Interface <span className="text-destructive">*</span>
            </Label>
            <Select
              value={parentInterface}
              onValueChange={setParentInterface}
              disabled={loading}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select interface" />
              </SelectTrigger>
              <SelectContent>
                {interfaces.length > 0 && (
                  <SelectGroup>
                    {stagedBridges.length > 0 && <SelectLabel>Available</SelectLabel>}
                    {interfaces.map((iface) => (
                      <SelectItem key={iface} value={iface}>
                        {iface}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {stagedBridges.length > 0 && (
                  <SelectGroup>
                    <SelectLabel className="flex items-center gap-1.5">
                      <GitBranch className="h-3 w-3" />
                      Staged Bridges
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
              The physical or logical interface to create this VLAN on
              {stagedBridges.length > 0 && " (includes staged bridges)"}
            </p>
          </div>

          {/* Secondary Settings - 2 column grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="mtu">MTU</Label>
              <Input
                id="mtu"
                type="number"
                min={68}
                max={65535}
                value={mtu}
                onChange={(e) => setMtu(e.target.value)}
                disabled={loading}
              />
            </div>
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
          </div>

          {/* Comment - Full width */}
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

          {/* Checkboxes Row */}
          <div className="flex flex-wrap items-center gap-6 pt-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="use-service-tag"
                checked={useServiceTag}
                onCheckedChange={(checked) => setUseServiceTag(checked === true)}
                disabled={loading}
              />
              <Label htmlFor="use-service-tag" className="text-sm font-normal cursor-pointer">
                Use Service Tag (QinQ)
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="disabled"
                checked={disabled}
                onCheckedChange={(checked) => setDisabled(checked === true)}
                disabled={loading}
              />
              <Label htmlFor="disabled" className="text-sm font-normal cursor-pointer">
                Disabled
              </Label>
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
              {isEditing ? "Stage Changes" : "Stage VLAN"}
            </>
          ) : (
            isEditing ? "Save Changes" : "Create VLAN"
          )}
        </Button>
      </div>
    </form>
  )
}
