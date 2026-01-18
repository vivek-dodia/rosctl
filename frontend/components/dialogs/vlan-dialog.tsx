"use client"

import { useState, useEffect } from "react"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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

interface VlanData {
  id?: string       // RouterOS ID (e.g., "*1E") - API returns as "id" not ".id"
  ".id"?: string    // Alternative key format (legacy)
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
  vlan?: VlanData | null  // If provided, we're editing; otherwise creating
  interfaces: string[]  // Available parent interfaces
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
  const isEditing = !!vlan

  // Form state
  const [name, setName] = useState("")
  const [vlanId, setVlanId] = useState("")
  const [parentInterface, setParentInterface] = useState("")
  const [mtu, setMtu] = useState("1500")
  const [useServiceTag, setUseServiceTag] = useState("false")
  const [arp, setArp] = useState("enabled")
  const [disabled, setDisabled] = useState("false")
  const [comment, setComment] = useState("")

  // UI state
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Reset form when dialog opens or vlan changes
  useEffect(() => {
    if (open) {
      if (vlan) {
        // Editing - populate form with existing values
        setName(vlan.name || "")
        setVlanId(vlan.vlan_id || "")
        setParentInterface(vlan.interface || "")
        setMtu(vlan.mtu || "1500")
        setUseServiceTag(vlan.use_service_tag || "false")
        setArp(vlan.arp || "enabled")
        setDisabled(vlan.disabled || "false")
        setComment(vlan.comment || "")
      } else {
        // Creating - reset form
        setName("")
        setVlanId("")
        setParentInterface(interfaces[0] || "")
        setMtu("1500")
        setUseServiceTag("false")
        setArp("enabled")
        setDisabled("false")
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
      // For add: only send required fields + non-default optional fields
      // For set: send all fields that are being changed
      const data: Record<string, any> = {
        name: name.trim(),
        vlan_id: vlanId.trim(),
        interface: parentInterface,
      }

      // Only include optional fields if they differ from defaults
      if (mtu.trim() !== "1500") {
        data.mtu = mtu.trim()
      }
      if (useServiceTag !== "false") {
        data.use_service_tag = useServiceTag
      }
      if (arp !== "enabled") {
        data.arp = arp
      }
      if (disabled !== "false") {
        data.disabled = disabled
      }
      if (comment.trim()) {
        data.comment = comment.trim()
      }

      // For editing, always send all fields to ensure updates are applied
      if (isEditing) {
        data.mtu = mtu.trim()
        data.use_service_tag = useServiceTag
        data.arp = arp
        data.disabled = disabled
      }

      const result = await api.resourceAction(deviceId, {
        resource: "/interface/vlan",
        action: isEditing ? "set" : "add",
        id: isEditing ? (vlan?.id || vlan?.[".id"]) : undefined,
        data,
      })

      if (result.success) {
        onSuccess()
        onOpenChange(false)
      } else {
        setError(result.error || "Operation failed")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit VLAN" : "Add VLAN"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "Modify the VLAN interface settings."
              : "Create a new VLAN interface on a parent interface."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            {/* Name */}
            <div className="grid gap-2">
              <Label htmlFor="name">Name *</Label>
              <Input
                id="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., vlan100"
                disabled={loading}
              />
            </div>

            {/* VLAN ID */}
            <div className="grid gap-2">
              <Label htmlFor="vlan-id">VLAN ID *</Label>
              <Input
                id="vlan-id"
                type="number"
                min={1}
                max={4094}
                value={vlanId}
                onChange={(e) => setVlanId(e.target.value)}
                placeholder="1-4094"
                disabled={loading}
              />
              <p className="text-xs text-muted-foreground">802.1Q VLAN tag (1-4094)</p>
            </div>

            {/* Parent Interface */}
            <div className="grid gap-2">
              <Label htmlFor="interface">Parent Interface *</Label>
              <Select
                value={parentInterface}
                onValueChange={setParentInterface}
                disabled={loading}
              >
                <SelectTrigger>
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
            </div>

            {/* MTU */}
            <div className="grid gap-2">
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

            {/* ARP */}
            <div className="grid gap-2">
              <Label htmlFor="arp">ARP</Label>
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

            {/* Use Service Tag */}
            <div className="grid gap-2">
              <Label htmlFor="service-tag">Use Service Tag (QinQ)</Label>
              <Select
                value={useServiceTag}
                onValueChange={setUseServiceTag}
                disabled={loading}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="false">No</SelectItem>
                  <SelectItem value="true">Yes</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Use 802.1ad service tag (0x88a8) instead of standard 802.1Q (0x8100)
              </p>
            </div>

            {/* Disabled */}
            <div className="grid gap-2">
              <Label htmlFor="disabled">Status</Label>
              <Select value={disabled} onValueChange={setDisabled} disabled={loading}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="false">Enabled</SelectItem>
                  <SelectItem value="true">Disabled</SelectItem>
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

            {/* Error */}
            {error && (
              <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
                {error}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isEditing ? "Save Changes" : "Create VLAN"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
