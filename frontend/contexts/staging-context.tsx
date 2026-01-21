"use client"

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from "react"
import {
  api,
  StagingSettings,
  StagedChange,
  StagedChangeCreate,
  StagedChangeList,
  StagedChangeStatus,
  BulkOperationResult,
  ExecutionResult,
} from "@/lib/api"
import { useToast } from "@/hooks/use-toast"

// Represents a staged resource that can be referenced by other staged changes
export interface StagedResource {
  id: number // staged change id
  name: string // display name (e.g., "vlan200", "bridge1")
  data: Record<string, unknown> // the staged data
  status: StagedChangeStatus
}

interface StagingContextValue {
  // Settings
  stagingEnabled: boolean
  requireDifferentApprover: boolean
  pendingCount: number
  settingsLoading: boolean

  // Actions
  toggleStaging: (enabled: boolean) => Promise<void>
  updateSettings: (settings: { staging_enabled?: boolean; staging_require_different_approver?: boolean }) => Promise<void>
  stageChange: (change: StagedChangeCreate, description?: string) => Promise<StagedChange | null>

  // Staged changes
  stagedChanges: StagedChange[]
  changesLoading: boolean
  approvedCount: number

  // Staged resources - for referencing in forms
  getStagedResources: (resourceType: string) => StagedResource[]
  allStagedChanges: StagedChange[] // All pending + approved changes for reference

  // Change operations
  fetchChanges: (statusFilter?: StagedChangeStatus | "all") => Promise<void>
  fetchAllPendingAndApproved: () => Promise<void>
  approveChanges: (changeIds: number[], comment?: string) => Promise<BulkOperationResult>
  rejectChanges: (changeIds: number[], comment?: string) => Promise<BulkOperationResult>
  executeChanges: (changeIds?: number[]) => Promise<ExecutionResult>
  deleteChange: (changeId: number) => Promise<void>

  // Refresh
  refetch: () => Promise<void>
}

const StagingContext = createContext<StagingContextValue | undefined>(undefined)

interface StagingProviderProps {
  deviceId: number
  children: ReactNode
}

export function StagingProvider({ deviceId, children }: StagingProviderProps) {
  const { toast } = useToast()

  // Settings state
  const [stagingEnabled, setStagingEnabled] = useState(false)
  const [requireDifferentApprover, setRequireDifferentApprover] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [approvedCount, setApprovedCount] = useState(0)
  const [settingsLoading, setSettingsLoading] = useState(true)

  // Changes state
  const [stagedChanges, setStagedChanges] = useState<StagedChange[]>([])
  const [allStagedChanges, setAllStagedChanges] = useState<StagedChange[]>([])
  const [changesLoading, setChangesLoading] = useState(false)

  // Fetch staging settings
  const fetchSettings = useCallback(async () => {
    try {
      setSettingsLoading(true)
      const settings = await api.getStagingSettings(deviceId)
      setStagingEnabled(settings.staging_enabled)
      setRequireDifferentApprover(settings.staging_require_different_approver)
      setPendingCount(settings.pending_count)
    } catch (err) {
      console.error("Failed to fetch staging settings:", err)
    } finally {
      setSettingsLoading(false)
    }
  }, [deviceId])

  // Fetch staged changes
  const fetchChanges = useCallback(async (statusFilter: StagedChangeStatus | "all" = "pending") => {
    try {
      setChangesLoading(true)
      const result = await api.getStagedChanges(deviceId, { status_filter: statusFilter })
      setStagedChanges(result.changes)
      setPendingCount(result.pending_count)
      setApprovedCount(result.approved_count)
    } catch (err) {
      console.error("Failed to fetch staged changes:", err)
    } finally {
      setChangesLoading(false)
    }
  }, [deviceId])

  // Fetch all pending and approved changes (for referencing in forms)
  const fetchAllPendingAndApproved = useCallback(async () => {
    try {
      // Fetch both pending and approved changes
      const [pendingResult, approvedResult] = await Promise.all([
        api.getStagedChanges(deviceId, { status_filter: "pending" }),
        api.getStagedChanges(deviceId, { status_filter: "approved" }),
      ])
      const all = [...pendingResult.changes, ...approvedResult.changes]
      setAllStagedChanges(all)
      setPendingCount(pendingResult.pending_count)
      setApprovedCount(approvedResult.approved_count)
    } catch (err) {
      console.error("Failed to fetch all staged changes:", err)
    }
  }, [deviceId])

  // Get staged resources of a specific type (for form dropdowns)
  const getStagedResources = useCallback((resourceType: string): StagedResource[] => {
    // Filter for "add" actions on the specified resource type
    return allStagedChanges
      .filter(change =>
        change.resource === resourceType &&
        change.action === "add" &&
        change.data
      )
      .map(change => {
        // Extract a display name from the data
        const data = change.data as Record<string, unknown>
        let name = ""

        // Try common name fields
        if (data.name) {
          name = String(data.name)
        } else if (data.vlan_id) {
          name = `vlan${data.vlan_id}`
        } else if (data.interface) {
          name = String(data.interface)
        } else {
          name = `staged-${change.id}`
        }

        return {
          id: change.id,
          name,
          data,
          status: change.status,
        }
      })
  }, [allStagedChanges])

  // Initial fetch
  useEffect(() => {
    fetchSettings()
  }, [fetchSettings])

  // Fetch all staged changes when staging becomes enabled
  useEffect(() => {
    if (stagingEnabled && !settingsLoading) {
      fetchAllPendingAndApproved()
    }
  }, [stagingEnabled, settingsLoading, fetchAllPendingAndApproved])

  // Toggle staging mode
  const toggleStaging = useCallback(async (enabled: boolean) => {
    try {
      const result = await api.updateStagingSettings(deviceId, { staging_enabled: enabled })
      setStagingEnabled(result.staging_enabled)
      setRequireDifferentApprover(result.staging_require_different_approver)
      setPendingCount(result.pending_count)
      toast({
        title: enabled ? "Staging Mode Enabled" : "Staging Mode Disabled",
        description: enabled
          ? "Configuration changes will now be queued for review."
          : "Configuration changes will be applied immediately.",
      })
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update staging settings",
        variant: "destructive",
      })
    }
  }, [deviceId, toast])

  // Update settings
  const updateSettings = useCallback(async (settings: { staging_enabled?: boolean; staging_require_different_approver?: boolean }) => {
    try {
      const result = await api.updateStagingSettings(deviceId, settings)
      setStagingEnabled(result.staging_enabled)
      setRequireDifferentApprover(result.staging_require_different_approver)
      setPendingCount(result.pending_count)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update staging settings",
        variant: "destructive",
      })
    }
  }, [deviceId, toast])

  // Stage a change
  const stageChange = useCallback(async (change: StagedChangeCreate, description?: string): Promise<StagedChange | null> => {
    try {
      const stagedChange = await api.createStagedChange(deviceId, {
        ...change,
        description: description || change.description,
      })
      setPendingCount(prev => prev + 1)
      // Add to allStagedChanges so it's immediately available for referencing
      setAllStagedChanges(prev => [...prev, stagedChange])
      return stagedChange
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to stage change",
        variant: "destructive",
      })
      return null
    }
  }, [deviceId, toast])

  // Approve changes
  const approveChanges = useCallback(async (changeIds: number[], comment?: string): Promise<BulkOperationResult> => {
    try {
      const result = await api.approveStagedChanges(deviceId, { change_ids: changeIds, comment })
      await fetchChanges("pending")
      if (result.success) {
        toast({
          title: "Changes Approved",
          description: `${result.processed} change(s) approved successfully.`,
        })
      } else {
        toast({
          title: "Partial Success",
          description: `${result.processed} approved, ${result.failed} failed.`,
          variant: "destructive",
        })
      }
      return result
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to approve changes",
        variant: "destructive",
      })
      throw err
    }
  }, [deviceId, fetchChanges, toast])

  // Reject changes
  const rejectChanges = useCallback(async (changeIds: number[], comment?: string): Promise<BulkOperationResult> => {
    try {
      const result = await api.rejectStagedChanges(deviceId, { change_ids: changeIds, comment })
      await fetchChanges("pending")
      if (result.success) {
        toast({
          title: "Changes Rejected",
          description: `${result.processed} change(s) rejected.`,
        })
      } else {
        toast({
          title: "Partial Success",
          description: `${result.processed} rejected, ${result.failed} failed.`,
          variant: "destructive",
        })
      }
      return result
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to reject changes",
        variant: "destructive",
      })
      throw err
    }
  }, [deviceId, fetchChanges, toast])

  // Execute changes
  const executeChanges = useCallback(async (changeIds?: number[]): Promise<ExecutionResult> => {
    try {
      const result = await api.executeStagedChanges(deviceId, changeIds ? { change_ids: changeIds } : undefined)
      await fetchChanges("approved")
      if (result.success) {
        toast({
          title: "Changes Executed",
          description: `${result.executed} change(s) applied successfully.`,
        })
      } else {
        toast({
          title: "Partial Success",
          description: `${result.executed} executed, ${result.failed} failed.`,
          variant: "destructive",
        })
      }
      return result
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to execute changes",
        variant: "destructive",
      })
      throw err
    }
  }, [deviceId, fetchChanges, toast])

  // Delete a change
  const deleteChange = useCallback(async (changeId: number) => {
    try {
      await api.deleteStagedChange(deviceId, changeId)
      setStagedChanges(prev => prev.filter(c => c.id !== changeId))
      setPendingCount(prev => Math.max(0, prev - 1))
      toast({
        title: "Change Deleted",
        description: "Staged change has been deleted.",
      })
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to delete change",
        variant: "destructive",
      })
    }
  }, [deviceId, toast])

  // Refetch all data
  const refetch = useCallback(async () => {
    await fetchSettings()
    if (stagingEnabled) {
      await fetchChanges("pending")
    }
  }, [fetchSettings, fetchChanges, stagingEnabled])

  return (
    <StagingContext.Provider
      value={{
        stagingEnabled,
        requireDifferentApprover,
        pendingCount,
        settingsLoading,
        toggleStaging,
        updateSettings,
        stageChange,
        stagedChanges,
        changesLoading,
        approvedCount,
        getStagedResources,
        allStagedChanges,
        fetchChanges,
        fetchAllPendingAndApproved,
        approveChanges,
        rejectChanges,
        executeChanges,
        deleteChange,
        refetch,
      }}
    >
      {children}
    </StagingContext.Provider>
  )
}

export function useStaging() {
  const context = useContext(StagingContext)
  if (context === undefined) {
    throw new Error("useStaging must be used within a StagingProvider")
  }
  return context
}

// Optional hook that returns null if outside provider (for conditional use)
export function useStagingOptional() {
  return useContext(StagingContext)
}
