"use client"

import { useState } from "react"
import { Loader2, Check, X, Play, Trash2, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { StagedChange } from "@/lib/api"
import { useStaging } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"

interface StagedChangeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  change: StagedChange
  onSuccess?: () => void
}

const statusColors: Record<string, string> = {
  pending: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20",
  approved: "bg-green-500/10 text-green-600 border-green-500/20",
  rejected: "bg-red-500/10 text-red-600 border-red-500/20",
  executed: "bg-blue-500/10 text-blue-600 border-blue-500/20",
  failed: "bg-red-500/10 text-red-600 border-red-500/20",
}

const actionLabels: Record<string, string> = {
  add: "Create",
  set: "Update",
  remove: "Delete",
  enable: "Enable",
  disable: "Disable",
}

export function StagedChangeDialog({
  open,
  onOpenChange,
  change,
  onSuccess,
}: StagedChangeDialogProps) {
  const { canManageDevices } = useAuth()
  const { approveChanges, rejectChanges, executeChanges, deleteChange } = useStaging()
  const [loading, setLoading] = useState(false)
  const [comment, setComment] = useState("")

  const handleApprove = async () => {
    setLoading(true)
    try {
      await approveChanges([change.id], comment || undefined)
      onOpenChange(false)
      onSuccess?.()
    } finally {
      setLoading(false)
    }
  }

  const handleReject = async () => {
    setLoading(true)
    try {
      await rejectChanges([change.id], comment || undefined)
      onOpenChange(false)
      onSuccess?.()
    } finally {
      setLoading(false)
    }
  }

  const handleExecute = async () => {
    setLoading(true)
    try {
      await executeChanges([change.id])
      onOpenChange(false)
      onSuccess?.()
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async () => {
    setLoading(true)
    try {
      await deleteChange(change.id)
      onOpenChange(false)
      onSuccess?.()
    } finally {
      setLoading(false)
    }
  }

  // Format resource path for display
  const resourceDisplay = change.resource.replace(/^\//, "").replace(/\//g, " / ")

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="capitalize">{actionLabels[change.action] || change.action}</span>
            <span className="text-muted-foreground font-normal">{resourceDisplay}</span>
          </DialogTitle>
          <DialogDescription>
            {change.description || `${change.action} operation on ${change.resource}`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Status */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Status:</span>
            <Badge variant="outline" className={statusColors[change.status]}>
              {change.status}
            </Badge>
          </div>

          {/* Data diff for set operations */}
          {change.action === "set" && change.data && change.original_state && (
            <div className="space-y-2">
              <Label>Changes</Label>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs uppercase">Current</span>
                  <pre className="bg-muted p-3 rounded-md overflow-auto max-h-48">
                    {JSON.stringify(change.original_state, null, 2)}
                  </pre>
                </div>
                <div className="space-y-1">
                  <span className="text-muted-foreground text-xs uppercase">Staged</span>
                  <pre className="bg-muted p-3 rounded-md overflow-auto max-h-48">
                    {JSON.stringify(change.data, null, 2)}
                  </pre>
                </div>
              </div>
            </div>
          )}

          {/* Data for add operations */}
          {change.action === "add" && change.data && (
            <div className="space-y-2">
              <Label>New Resource Data</Label>
              <pre className="bg-muted p-3 rounded-md text-sm overflow-auto max-h-48">
                {JSON.stringify(change.data, null, 2)}
              </pre>
            </div>
          )}

          {/* Target ID for remove/enable/disable */}
          {["remove", "enable", "disable"].includes(change.action) && change.resource_item_id && (
            <div className="space-y-2">
              <Label>Target Resource ID</Label>
              <code className="text-sm bg-muted px-2 py-1 rounded">{change.resource_item_id}</code>
            </div>
          )}

          {/* Execution result */}
          {change.execution_result && (
            <div className="space-y-2">
              <Label>Execution Result</Label>
              <pre className="bg-muted p-3 rounded-md text-sm overflow-auto max-h-32">
                {JSON.stringify(change.execution_result, null, 2)}
              </pre>
            </div>
          )}

          {/* Review comment */}
          {change.review_comment && (
            <div className="space-y-2">
              <Label>Review Comment</Label>
              <p className="text-sm text-muted-foreground bg-muted p-3 rounded-md">
                {change.review_comment}
              </p>
            </div>
          )}

          {/* Metadata */}
          <div className="grid grid-cols-2 gap-4 text-sm pt-2 border-t">
            <div>
              <span className="text-muted-foreground">Created by:</span>{" "}
              <span>{change.created_by?.username || "Unknown"}</span>
            </div>
            <div>
              <span className="text-muted-foreground">Created:</span>{" "}
              <span>{new Date(change.created_at).toLocaleString()}</span>
            </div>
            {change.reviewed_by && (
              <>
                <div>
                  <span className="text-muted-foreground">Reviewed by:</span>{" "}
                  <span>{change.reviewed_by.username}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Reviewed:</span>{" "}
                  <span>{change.reviewed_at ? new Date(change.reviewed_at).toLocaleString() : "-"}</span>
                </div>
              </>
            )}
          </div>

          {/* Comment input for pending changes */}
          {change.status === "pending" && canManageDevices && (
            <div className="space-y-2">
              <Label htmlFor="comment">Comment (optional)</Label>
              <Textarea
                id="comment"
                placeholder="Add a comment for your review..."
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
              />
            </div>
          )}
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {change.status === "pending" && canManageDevices && (
            <>
              <Button
                variant="outline"
                onClick={handleDelete}
                disabled={loading}
                className="text-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </Button>
              <div className="flex-1" />
              <Button
                variant="outline"
                onClick={handleReject}
                disabled={loading}
              >
                {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <X className="h-4 w-4 mr-2" />}
                Reject
              </Button>
              <Button onClick={handleApprove} disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Check className="h-4 w-4 mr-2" />}
                Approve
              </Button>
            </>
          )}

          {change.status === "approved" && canManageDevices && (
            <>
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Close
              </Button>
              <Button onClick={handleExecute} disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                Execute Now
              </Button>
            </>
          )}

          {!["pending", "approved"].includes(change.status) && (
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
