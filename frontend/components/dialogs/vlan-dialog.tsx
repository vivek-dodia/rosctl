"use client"

import { useState, useEffect } from "react"
import { Loader2, AlertCircle } from "lucide-react"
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
import { api } from "@/lib/api"
import { toast } from "@/hooks/use-toast"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"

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

interface VlanDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  deviceId: number
  vlan?: VlanData | null
  interfaces: string[]
  onSuccess: () => void
}

export function VlanDialog({
  open,
  onOpenChange,
  deviceId,
  vlan,
  interfaces,
  onSuccess,
}: VlanDialogProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()
  const isEditing = !!vlan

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

  // Reset form when dialog opens or vlan changes
  useEffect(() => {
    if (open) {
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
    }
  }, [open, vlan, interfaces])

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

      if (stagingEnabled && staging) {
        if (isEditing) {
          await staging.stageChange(
            {
              resource: "/interface/vlan",
              action: "set",
              resource_item_id: vlan?.id || vlan?.[".id"],
              data,
            },
            `Update VLAN ${name}`
          )
        } else {
          await staging.stageChange(
            {
              resource: "/interface/vlan",
              action: "add",
              data,
            },
            `Create VLAN ${name} (ID ${vlanId})`
          )
        }
        toast({
          title: "Staged",
          description: `VLAN ${isEditing ? "update" : "creation"} has been staged.`,
        })
        onSuccess()
        onOpenChange(false)
      } else {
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
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit VLAN" : "Create VLAN"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Modify the VLAN interface settings."
              : "Create a new VLAN interface for network segmentation."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="grid gap-5 py-4">
            {/* Primary Settings - 2 column grid */}
            <div className="grid grid-cols-2 gap-4">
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
                  className="h-9"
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
                  className="h-9"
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
                <SelectTrigger className="h-9">
                  <SelectValue placeholder="Select interface" />
                </SelectTrigger>
                <SelectContent>
                  {interfaces.map((iface) => (
                    <SelectItem key={iface} value={iface}>
                      {iface}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                The physical or logical interface to create this VLAN on
              </p>
            </div>

            {/* Secondary Settings - 2 column grid */}
            <div className="grid grid-cols-2 gap-4">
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
                  className="h-9"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="arp">ARP Mode</Label>
                <Select value={arp} onValueChange={setArp} disabled={loading}>
                  <SelectTrigger className="h-9">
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
                className="h-9"
              />
            </div>

            {/* Checkboxes Row */}
            <div className="flex items-center gap-6 pt-1">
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

            {/* Error */}
            {error && (
              <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
                <AlertCircle className="h-4 w-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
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
              {isEditing ? "Save Changes" : "Create VLAN"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
