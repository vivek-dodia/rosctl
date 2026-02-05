"use client"

import { useState } from "react"
import { Loader2, AlertTriangle, GitBranch } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { api } from "@/lib/api"
import { useStagingOptional } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"

interface DeleteResourceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  deviceId: number
  resource: string  // e.g., "/interface/vlan"
  resourceId: string  // The .id value
  resourceName: string  // Display name for the confirmation message
  resourceType: string  // e.g., "VLAN", "IP Address", etc.
  onSuccess: () => void
}

export function DeleteResourceDialog({
  open,
  onOpenChange,
  deviceId,
  resource,
  resourceId,
  resourceName,
  resourceType,
  onSuccess,
}: DeleteResourceDialogProps) {
  const staging = useStagingOptional()
  const stagingEnabled = staging?.stagingEnabled ?? false
  const { canManageDevices } = useAuth()

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleDelete = async () => {
    setError(null)
    setLoading(true)

    try {
      if (stagingEnabled && staging) {
        // Stage the delete operation
        const result = await staging.stageChange(
          {
            resource,
            action: "remove",
            resource_item_id: resourceId,
          },
          `Delete ${resourceType} ${resourceName}`
        )

        if (result) {
          onSuccess()
          onOpenChange(false)
        } else {
          setError("Failed to stage delete operation")
        }
      } else {
        // Execute directly
        const result = await api.resourceAction(deviceId, {
          resource,
          action: "remove",
          id: resourceId,
        })

        if (result.success) {
          onSuccess()
          onOpenChange(false)
        } else {
          setError(result.error || "Failed to delete resource")
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete resource")
    } finally {
      setLoading(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            {stagingEnabled ? (
              <GitBranch className="h-5 w-5 text-primary" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-destructive" />
            )}
            {stagingEnabled ? `Stage Delete: ${resourceType}` : `Delete ${resourceType}`}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {stagingEnabled ? (
              <>
                This will queue the deletion of <span className="font-medium text-foreground">{resourceName}</span> for review.
                The change will not be applied until approved and executed.
              </>
            ) : (
              <>
                Are you sure you want to delete <span className="font-medium text-foreground">{resourceName}</span>?
                This action cannot be undone.
              </>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>

        {error && (
          <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
            {error}
          </div>
        )}

        <AlertDialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            variant={stagingEnabled ? "default" : "destructive"}
            onClick={handleDelete}
            disabled={!canManageDevices || loading}
          >
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {stagingEnabled ? "Stage Delete" : "Delete"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
