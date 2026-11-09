"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import {
  Loader2,
  Check,
  X,
  Play,
  Trash2,
  RefreshCw,
  GitBranch,
  ChevronDown,
  ChevronRight,
} from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import { StagingProvider, useStaging } from "@/contexts/staging-context"
import { api, Device, StagedChange, StagedChangeStatus } from "@/lib/api"
import { useToast } from "@/hooks/use-toast"
import { useAuth } from "@/contexts/auth-context"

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

const actionIcons: Record<string, string> = {
  add: "+",
  set: "~",
  remove: "-",
  enable: "E",
  disable: "D",
}

function StagingContent({ device }: { device: Device }) {
  const router = useRouter()
  const { toast } = useToast()
  const { canManageDevices, canManageUsers } = useAuth()
  const {
    stagingEnabled,
    stagedChanges,
    changesLoading,
    pendingCount,
    approvedCount,
    fetchChanges,
    approveChanges,
    rejectChanges,
    executeChanges,
    deleteChange,
  } = useStaging()

  const [activeTab, setActiveTab] = useState<StagedChangeStatus | "all">("pending")
  const [selectedIds, setSelectedIds] = useState<number[]>([])
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [actionLoading, setActionLoading] = useState<number | null>(null)
  const [comment, setComment] = useState("")

  const deviceName = device.identity || device.name || device.host || `Device ${device.id}`

  // Fetch changes when tab changes
  useEffect(() => {
    fetchChanges(activeTab)
    setExpandedId(null)
    setComment("")
  }, [activeTab, fetchChanges])

  const handleTabChange = (value: string) => {
    setActiveTab(value as StagedChangeStatus | "all")
    setSelectedIds([])
    setExpandedId(null)
  }

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  const toggleSelectAll = () => {
    if (selectedIds.length === stagedChanges.length) {
      setSelectedIds([])
    } else {
      setSelectedIds(stagedChanges.map((c) => c.id))
    }
  }

  const handleRowClick = (change: StagedChange) => {
    if (expandedId === change.id) {
      setExpandedId(null)
      setComment("")
    } else {
      setExpandedId(change.id)
      setComment("")
    }
  }

  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return
    setLoading(true)
    try {
      await approveChanges(selectedIds)
      setSelectedIds([])
    } finally {
      setLoading(false)
    }
  }

  const handleBulkReject = async () => {
    if (selectedIds.length === 0) return
    setLoading(true)
    try {
      await rejectChanges(selectedIds)
      setSelectedIds([])
    } finally {
      setLoading(false)
    }
  }

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return
    setLoading(true)
    try {
      for (const id of selectedIds) {
        await deleteChange(id)
      }
      setSelectedIds([])
    } finally {
      setLoading(false)
    }
  }

  const handleExecuteAll = async () => {
    setLoading(true)
    try {
      await executeChanges()
      setActiveTab("all")  // executed changes live in the History tab
    } finally {
      setLoading(false)
    }
  }

  const handleApprove = async (change: StagedChange) => {
    setActionLoading(change.id)
    try {
      await approveChanges([change.id], comment || undefined)
      setExpandedId(null)
      setComment("")
    } finally {
      setActionLoading(null)
    }
  }

  const handleReject = async (change: StagedChange) => {
    setActionLoading(change.id)
    try {
      await rejectChanges([change.id], comment || undefined)
      setExpandedId(null)
      setComment("")
    } finally {
      setActionLoading(null)
    }
  }

  const handleExecute = async (change: StagedChange) => {
    setActionLoading(change.id)
    try {
      await executeChanges([change.id])
      setExpandedId(null)
    } finally {
      setActionLoading(null)
    }
  }

  const handleDelete = async (change: StagedChange) => {
    setActionLoading(change.id)
    try {
      await deleteChange(change.id)
      setExpandedId(null)
    } finally {
      setActionLoading(null)
    }
  }

  const formatRelativeTime = (date: string) => {
    const now = new Date()
    const then = new Date(date)
    const diff = now.getTime() - then.getTime()
    const minutes = Math.floor(diff / 60000)
    const hours = Math.floor(diff / 3600000)
    const days = Math.floor(diff / 86400000)

    if (minutes < 1) return "just now"
    if (minutes < 60) return `${minutes}m ago`
    if (hours < 24) return `${hours}h ago`
    return `${days}d ago`
  }

  if (!stagingEnabled) {
    return (
      <div className="text-center py-12">
        <GitBranch className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
        <h3 className="text-lg font-medium mb-2">Staging Mode Disabled</h3>
        <p className="text-muted-foreground mb-4">
          Enable staging mode for this device to queue and review configuration changes.
        </p>
        <Button onClick={() => router.push(`/devices/${device.id}`)}>
          Back to Device
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <div className="flex items-center justify-between gap-4">
          <TabsList>
            <TabsTrigger value="pending" className="gap-2">
              Pending
              {pendingCount > 0 && (
                <Badge variant="secondary" className="h-5 min-w-5 px-1.5">
                  {pendingCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="approved" className="gap-2">
              Approved
              {approvedCount > 0 && (
                <Badge variant="secondary" className="h-5 min-w-5 px-1.5">
                  {approvedCount}
                </Badge>
              )}
            </TabsTrigger>
            <TabsTrigger value="all">History</TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => fetchChanges(activeTab)}
              disabled={changesLoading}
            >
              <RefreshCw className={`h-4 w-4 ${changesLoading ? "animate-spin" : ""}`} />
            </Button>

            {activeTab === "approved" && approvedCount > 0 && canManageUsers && (
              <Button onClick={handleExecuteAll} disabled={loading}>
                {loading ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <Play className="h-4 w-4 mr-2" />
                )}
                Execute All
              </Button>
            )}
          </div>
        </div>

        <TabsContent value={activeTab} className="mt-4">
          {changesLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : stagedChanges.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              No {activeTab === "all" ? "" : activeTab} changes found.
            </div>
          ) : (
            <>
              {/* Bulk actions toolbar */}
              {selectedIds.length > 0 && activeTab === "pending" && (
                <div className="flex items-center gap-2 p-3 bg-muted/50 rounded-lg mb-4">
                  <span className="text-sm text-muted-foreground">
                    {selectedIds.length} selected
                  </span>
                  <div className="flex-1" />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleBulkDelete}
                    disabled={loading}
                  >
                    <Trash2 className="h-4 w-4 mr-1" />
                    Delete
                  </Button>
                  {canManageUsers && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleBulkReject}
                        disabled={loading}
                      >
                        <X className="h-4 w-4 mr-1" />
                        Reject
                      </Button>
                      <Button size="sm" onClick={handleBulkApprove} disabled={loading}>
                        <Check className="h-4 w-4 mr-1" />
                        Approve
                      </Button>
                    </>
                  )}
                </div>
              )}

              {/* Changes list */}
              <div className="bg-card rounded-lg border border-border overflow-hidden">
                {/* Header */}
                <div className={`grid ${activeTab === "pending" ? "grid-cols-[40px_32px_minmax(200px,1fr)_minmax(200px,2fr)_90px_100px_70px]" : "grid-cols-[32px_minmax(200px,1fr)_minmax(200px,2fr)_90px_100px_70px]"} bg-muted/30 text-left text-sm text-muted-foreground`}>
                  {activeTab === "pending" && (
                    <div className="px-3 py-2.5 flex items-center">
                      <Checkbox
                        checked={selectedIds.length === stagedChanges.length && stagedChanges.length > 0}
                        onCheckedChange={toggleSelectAll}
                      />
                    </div>
                  )}
                  <div className="px-2 py-2.5"></div>
                  <div className="px-3 py-2.5 font-medium">Resource</div>
                  <div className="px-3 py-2.5 font-medium">Description</div>
                  <div className="px-3 py-2.5 font-medium">Status</div>
                  <div className="px-3 py-2.5 font-medium">Created By</div>
                  <div className="px-3 py-2.5 font-medium text-right">Time</div>
                </div>

                {/* Rows */}
                <div className="divide-y divide-border">
                  {stagedChanges.map((change) => {
                    const isExpanded = expandedId === change.id
                    const isLoading = actionLoading === change.id

                    return (
                      <div key={change.id}>
                        {/* Row */}
                        <div
                          className={`grid ${activeTab === "pending" ? "grid-cols-[40px_32px_minmax(200px,1fr)_minmax(200px,2fr)_90px_100px_70px]" : "grid-cols-[32px_minmax(200px,1fr)_minmax(200px,2fr)_90px_100px_70px]"} transition-colors cursor-pointer ${
                            isExpanded ? "bg-muted/50" : "hover:bg-muted/20"
                          }`}
                          onClick={() => handleRowClick(change)}
                        >
                          {activeTab === "pending" && (
                            <div
                              className="px-3 py-2.5 flex items-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={selectedIds.includes(change.id)}
                                onCheckedChange={() => toggleSelect(change.id)}
                              />
                            </div>
                          )}
                          <div className="px-2 py-2.5 flex items-center">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="px-3 py-2.5 flex items-center gap-2">
                            <Badge variant="outline" className="font-mono text-xs shrink-0">
                              {actionIcons[change.action] || change.action}
                            </Badge>
                            <span className="font-mono text-sm truncate">
                              {change.resource.replace(/^\//, "").replace(/\//g, " / ")}
                            </span>
                          </div>
                          <div className="px-3 py-2.5 text-sm truncate">
                            {change.description || "-"}
                          </div>
                          <div className="px-3 py-2.5">
                            <Badge variant="outline" className={`text-xs ${statusColors[change.status]}`}>
                              {change.status}
                            </Badge>
                          </div>
                          <div className="px-3 py-2.5 text-sm truncate">
                            {change.created_by?.username || "Unknown"}
                          </div>
                          <div className="px-3 py-2.5 text-sm text-muted-foreground text-right">
                            {formatRelativeTime(change.created_at)}
                          </div>
                        </div>

                        {/* Expanded Content */}
                        <div
                          className={`grid transition-all duration-300 ease-in-out ${
                            isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                          }`}
                        >
                          <div className="overflow-hidden">
                            <div className="border-t border-border bg-muted/10 p-4">
                              {/* Horizontal layout: Data panels + Metadata + Actions */}
                              <div className="flex gap-4 items-start">
                                {/* Data section - takes most space */}
                                <div className="flex-1 min-w-0">
                                  {/* Data diff for set operations */}
                                  {change.action === "set" && change.data && change.original_state && (
                                    <div className="grid grid-cols-2 gap-4">
                                      <div>
                                        <span className="text-muted-foreground text-xs font-medium block mb-1.5">Current State</span>
                                        <pre className="bg-background border border-border p-3 rounded text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                                          {JSON.stringify(change.original_state, null, 2)}
                                        </pre>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground text-xs font-medium block mb-1.5">Staged Changes</span>
                                        <pre className="bg-background border border-border p-3 rounded text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                                          {JSON.stringify(change.data, null, 2)}
                                        </pre>
                                      </div>
                                    </div>
                                  )}

                                  {/* Data for add operations */}
                                  {change.action === "add" && change.data && (
                                    <div>
                                      <span className="text-muted-foreground text-xs font-medium block mb-1.5">New Resource Data</span>
                                      <pre className="bg-background border border-border p-3 rounded text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">
                                        {JSON.stringify(change.data, null, 2)}
                                      </pre>
                                    </div>
                                  )}

                                  {/* Target ID for remove/enable/disable */}
                                  {["remove", "enable", "disable"].includes(change.action) && change.resource_item_id && (
                                    <div className="flex items-center gap-3">
                                      <span className="text-muted-foreground text-xs font-medium">Target Resource ID:</span>
                                      <code className="text-sm bg-background border border-border px-3 py-1.5 rounded font-mono">{change.resource_item_id}</code>
                                    </div>
                                  )}

                                  {/* Execution result */}
                                  {change.execution_result && (
                                    <div className="mt-4">
                                      <span className="text-muted-foreground text-xs font-medium block mb-1.5">Execution Result</span>
                                      <pre className={`p-3 rounded text-xs font-mono leading-relaxed whitespace-pre-wrap break-words border ${
                                        change.execution_result.success
                                          ? "bg-green-500/5 border-green-500/20"
                                          : "bg-red-500/5 border-red-500/20"
                                      }`}>
                                        {JSON.stringify(change.execution_result, null, 2)}
                                      </pre>
                                    </div>
                                  )}

                                  {/* Review comment */}
                                  {change.review_comment && (
                                    <div className="mt-4">
                                      <span className="text-muted-foreground text-xs font-medium block mb-1.5">Review Comment</span>
                                      <p className="text-sm bg-background border border-border p-3 rounded">
                                        {change.review_comment}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                {/* Right panel - Metadata & Actions combined */}
                                <div className="w-64 flex-shrink-0 bg-background border border-border rounded-lg overflow-hidden">
                                  {/* Metadata section */}
                                  <div className="px-4 py-3 bg-muted/30 border-b border-border">
                                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                                      <div>
                                        <span className="text-muted-foreground block">Created by</span>
                                        <span className="font-medium">{change.created_by?.username || "Unknown"}</span>
                                      </div>
                                      <div>
                                        <span className="text-muted-foreground block">Date</span>
                                        <span>{new Date(change.created_at).toLocaleDateString()}</span>
                                      </div>
                                      {change.reviewed_by && (
                                        <>
                                          <div>
                                            <span className="text-muted-foreground block">Reviewed by</span>
                                            <span className="font-medium">{change.reviewed_by.username}</span>
                                          </div>
                                          <div>
                                            <span className="text-muted-foreground block">Date</span>
                                            <span>{change.reviewed_at ? new Date(change.reviewed_at).toLocaleDateString() : "-"}</span>
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  </div>

                                  {/* Actions section */}
                                  <div className="p-4">
                                    {change.status === "pending" && canManageUsers && (
                                      <div className="space-y-3">
                                        <Textarea
                                          id={`comment-${change.id}`}
                                          placeholder="Add review comment..."
                                          value={comment}
                                          onChange={(e) => setComment(e.target.value)}
                                          rows={2}
                                          className="text-sm resize-none border-border"
                                          onClick={(e) => e.stopPropagation()}
                                        />
                                        <div className="flex gap-2">
                                          <Button
                                            size="sm"
                                            className="flex-1"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleApprove(change)
                                            }}
                                            disabled={isLoading}
                                          >
                                            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Check className="h-4 w-4 mr-1.5" />Approve</>}
                                          </Button>
                                          <Button
                                            variant="outline"
                                            size="sm"
                                            className="flex-1"
                                            onClick={(e) => {
                                              e.stopPropagation()
                                              handleReject(change)
                                            }}
                                            disabled={isLoading}
                                          >
                                            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><X className="h-4 w-4 mr-1.5" />Reject</>}
                                          </Button>
                                        </div>
                                        <button
                                          className="w-full text-xs text-muted-foreground hover:text-destructive transition-colors py-1"
                                          onClick={(e) => {
                                            e.stopPropagation()
                                            handleDelete(change)
                                          }}
                                          disabled={isLoading}
                                        >
                                          {isLoading ? <Loader2 className="h-3 w-3 inline mr-1 animate-spin" /> : <Trash2 className="h-3 w-3 inline mr-1" />}
                                          Delete this change
                                        </button>
                                      </div>
                                    )}

                                    {change.status === "approved" && canManageUsers && (
                                      <Button
                                        className="w-full"
                                        onClick={(e) => {
                                          e.stopPropagation()
                                          handleExecute(change)
                                        }}
                                        disabled={isLoading}
                                      >
                                        {isLoading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Play className="h-4 w-4 mr-2" />}
                                        Execute Now
                                      </Button>
                                    )}

                                    {!["pending", "approved"].includes(change.status) && (
                                      <p className="text-xs text-muted-foreground text-center">
                                        This change has been {change.status}.
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}

export default function StagingPage() {
  const params = useParams()
  const deviceId = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchDevice = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await api.getDevice(deviceId)
      setDevice(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load device")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  useEffect(() => {
    fetchDevice()
  }, [fetchDevice])

  if (loading) {
    return (
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />
        <div className="flex items-center justify-center h-screen">
          <Loader2 className="h-8 w-8 animate-spin text-foreground" />
        </div>
      </div>
    )
  }

  if (error || !device) {
    return (
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />
        <div className="flex items-center justify-center h-screen">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
            <p className="text-destructive">{error || "Device not found"}</p>
          </div>
        </div>
      </div>
    )
  }

  const deviceName = device.identity || device.name || device.host || `Device ${deviceId}`

  return (
    <div className="relative min-h-screen w-full bg-background text-foreground">
      <Header />

      <main className="pt-14 pb-8">
        <div className="w-full px-6 py-6">
          <ResourcePageHeader
            breadcrumbs={[
              { label: "Devices", href: "/devices" },
              { label: deviceName, href: `/devices/${deviceId}` },
              { label: "Staged Changes" },
            ]}
            title="Staged Changes"
            description="Review and approve configuration changes before applying them to the device."
          />

          <div className="mt-8">
            <StagingProvider deviceId={deviceId}>
              <StagingContent device={device} />
            </StagingProvider>
          </div>
        </div>
      </main>
    </div>
  )
}
