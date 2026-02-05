"use client"

import { useEffect, useState } from "react"
import { api, PermissionSet, PermissionSetCreate, AvailableActionsResponse } from "@/lib/api"
import { Loader2, Plus, Pencil, Trash2, Shield, ChevronDown, ChevronRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { useAuth } from "@/contexts/auth-context"

export function PermissionSetsSection() {
  const { canManageDevices } = useAuth()
  const [permissionSets, setPermissionSets] = useState<PermissionSet[]>([])
  const [availableActions, setAvailableActions] = useState<AvailableActionsResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Dialog states
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [selectedSet, setSelectedSet] = useState<PermissionSet | null>(null)

  // Form states
  const [formName, setFormName] = useState("")
  const [formDescription, setFormDescription] = useState("")
  const [formActions, setFormActions] = useState<string[]>([])
  const [formLoading, setFormLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  // Category expansion states
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set())

  const fetchPermissionSets = async () => {
    try {
      setLoading(true)
      setError(null)
      const response = await api.getPermissionSets()
      setPermissionSets(response.permission_sets)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch permission sets")
    } finally {
      setLoading(false)
    }
  }

  const fetchAvailableActions = async () => {
    try {
      const response = await api.getAvailableActions()
      setAvailableActions(response)
    } catch (err) {
      console.error("Failed to fetch available actions:", err)
    }
  }

  useEffect(() => {
    fetchPermissionSets()
    fetchAvailableActions()
  }, [])

  const resetForm = () => {
    setFormName("")
    setFormDescription("")
    setFormActions([])
    setFormError(null)
    setExpandedCategories(new Set())
  }

  const openCreateDialog = () => {
    resetForm()
    setIsCreateOpen(true)
  }

  const openEditDialog = (set: PermissionSet) => {
    setSelectedSet(set)
    setFormName(set.name)
    setFormDescription(set.description || "")
    setFormActions([...set.actions])
    setFormError(null)
    // Expand categories that have selected actions
    if (availableActions) {
      const expanded = new Set<string>()
      Object.entries(availableActions.categories).forEach(([category, actions]) => {
        if (actions.some(action => set.actions.includes(action))) {
          expanded.add(category)
        }
      })
      setExpandedCategories(expanded)
    }
    setIsEditOpen(true)
  }

  const openDeleteDialog = (set: PermissionSet) => {
    setSelectedSet(set)
    setIsDeleteOpen(true)
  }

  const toggleAction = (action: string) => {
    setFormActions(prev => {
      if (prev.includes(action)) {
        return prev.filter(a => a !== action)
      }
      return [...prev, action]
    })
  }

  const toggleCategory = (category: string) => {
    setExpandedCategories(prev => {
      const next = new Set(prev)
      if (next.has(category)) {
        next.delete(category)
      } else {
        next.add(category)
      }
      return next
    })
  }

  const selectAllInCategory = (category: string) => {
    if (!availableActions) return
    const categoryActions = availableActions.categories[category] || []
    setFormActions(prev => {
      const newActions = new Set(prev)
      categoryActions.forEach(action => newActions.add(action))
      return Array.from(newActions)
    })
  }

  const deselectAllInCategory = (category: string) => {
    if (!availableActions) return
    const categoryActions = availableActions.categories[category] || []
    setFormActions(prev => prev.filter(action => !categoryActions.includes(action)))
  }

  const getCategorySelectedCount = (category: string): number => {
    if (!availableActions) return 0
    const categoryActions = availableActions.categories[category] || []
    return categoryActions.filter(action => formActions.includes(action)).length
  }

  const handleCreate = async () => {
    setFormLoading(true)
    setFormError(null)
    try {
      await api.createPermissionSet({
        name: formName,
        description: formDescription || undefined,
        actions: formActions,
      })
      setIsCreateOpen(false)
      fetchPermissionSets()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create permission set")
    } finally {
      setFormLoading(false)
    }
  }

  const handleUpdate = async () => {
    if (!selectedSet) return
    setFormLoading(true)
    setFormError(null)
    try {
      await api.updatePermissionSet(selectedSet.id, {
        name: formName,
        description: formDescription || undefined,
        actions: formActions,
      })
      setIsEditOpen(false)
      fetchPermissionSets()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update permission set")
    } finally {
      setFormLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!selectedSet) return
    try {
      await api.deletePermissionSet(selectedSet.id)
      setIsDeleteOpen(false)
      fetchPermissionSets()
    } catch (err) {
      console.error("Failed to delete permission set:", err)
    }
  }

  const renderActionSelector = () => {
    if (!availableActions) {
      return (
        <div className="flex items-center justify-center h-20">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )
    }

    return (
      <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
        {Object.entries(availableActions.categories).map(([category, actions]) => {
          const isExpanded = expandedCategories.has(category)
          const selectedCount = getCategorySelectedCount(category)
          const totalCount = actions.length

          return (
            <div key={category} className="border border-border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => toggleCategory(category)}
                className="w-full flex items-center justify-between p-3 bg-muted/30 hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center gap-2">
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  )}
                  <span className="font-medium text-sm">{category}</span>
                </div>
                <span className="text-xs text-muted-foreground">
                  {selectedCount}/{totalCount} selected
                </span>
              </button>

              {isExpanded && (
                <div className="p-3 space-y-2">
                  <div className="flex items-center gap-2 pb-2 border-b border-border">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => selectAllInCategory(category)}
                    >
                      Select All
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => deselectAllInCategory(category)}
                    >
                      Deselect All
                    </Button>
                  </div>
                  <div className="grid gap-1">
                    {actions.map(action => (
                      <label
                        key={action}
                        className={`
                          flex items-center gap-3 p-2 rounded cursor-pointer transition-colors
                          ${formActions.includes(action) ? 'bg-muted/50' : 'hover:bg-muted/30'}
                        `}
                      >
                        <input
                          type="checkbox"
                          checked={formActions.includes(action)}
                          onChange={() => toggleAction(action)}
                          className="h-4 w-4 rounded"
                        />
                        <div className="flex-1 min-w-0">
                          <span className="text-sm font-medium block">{action}</span>
                          <span className="text-xs text-muted-foreground block truncate">
                            {availableActions.actions[action]}
                          </span>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
        <p className="text-destructive text-sm">{error}</p>
      </div>
    )
  }

  return (
    <>
      {permissionSets.length === 0 ? (
        <div className="bg-card rounded-lg border border-border p-6 text-center">
          <Shield className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
          <p className="text-muted-foreground">No permission sets created</p>
          <p className="text-sm text-muted-foreground mt-1 mb-4">
            Create permission sets to control what actions users can perform
          </p>
          {canManageDevices && (
            <Button onClick={openCreateDialog} size="sm">
              <Plus className="h-4 w-4 mr-1" />
              Create Permission Set
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {canManageDevices && (
            <div className="flex justify-end">
              <Button onClick={openCreateDialog} size="sm">
                <Plus className="h-4 w-4 mr-1" />
                Create Permission Set
              </Button>
            </div>
          )}
          <div className="bg-card rounded-lg border border-border overflow-hidden">
            <table className="w-full">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="text-left p-3 text-xs font-medium text-muted-foreground">Name</th>
                  <th className="text-left p-3 text-xs font-medium text-muted-foreground">Actions</th>
                  <th className="text-left p-3 text-xs font-medium text-muted-foreground">Created</th>
                  {canManageDevices && (
                    <th className="text-right p-3 text-xs font-medium text-muted-foreground">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {permissionSets.map((set) => (
                  <tr key={set.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                    <td className="p-3">
                      <div>
                        <p className="text-sm font-medium">{set.name}</p>
                        {set.description && (
                          <p className="text-xs text-muted-foreground">{set.description}</p>
                        )}
                      </div>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-muted-foreground">
                        {set.actions.length} permission{set.actions.length !== 1 ? "s" : ""}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-muted-foreground">
                        {new Date(set.created_at).toLocaleDateString()}
                      </span>
                    </td>
                    {canManageDevices && (
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openEditDialog(set)}
                            className="h-8 w-8 p-0"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => openDeleteDialog(set)}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Permission Set Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Create Permission Set</DialogTitle>
            <DialogDescription>
              Define a set of permissions that can be assigned to users.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4 flex-1 overflow-hidden flex flex-col">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Network Technician, Read-Only Admin"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Describe what this permission set allows..."
                rows={2}
              />
            </div>
            <div className="space-y-2 flex-1 overflow-hidden flex flex-col">
              <Label>Permissions ({formActions.length} selected)</Label>
              <div className="flex-1 overflow-hidden">
                {renderActionSelector()}
              </div>
            </div>
            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={formLoading || !formName}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Permission Set
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Permission Set Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>Edit Permission Set</DialogTitle>
            <DialogDescription>
              Update the permissions for this set.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4 flex-1 overflow-hidden flex flex-col">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input
                id="edit-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Network Technician"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description (optional)</Label>
              <Textarea
                id="edit-description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Describe what this permission set allows..."
                rows={2}
              />
            </div>
            <div className="space-y-2 flex-1 overflow-hidden flex flex-col">
              <Label>Permissions ({formActions.length} selected)</Label>
              <div className="flex-1 overflow-hidden">
                {renderActionSelector()}
              </div>
            </div>
            {formError && (
              <p className="text-sm text-destructive">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={formLoading || !formName}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Permission Set</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{selectedSet?.name}&quot;?
              Users assigned to this permission set will fall back to their role defaults.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
