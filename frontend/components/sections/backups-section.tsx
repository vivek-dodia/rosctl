"use client"

import { useState, useEffect } from "react"
import { api, Backup, BackupDetail, Settings } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import {
  Archive,
  Download,
  Trash2,
  RefreshCw,
  Github,
  Clock,
  FileText,
  AlertCircle,
  Check,
  Loader2,
  Plus,
  Info,
  Copy,
} from "lucide-react"
import { formatDistanceToNow } from "date-fns"

interface BackupsSectionProps {
  deviceId: number
  refreshKey?: number
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B"
  const k = 1024
  const sizes = ["B", "KB", "MB", "GB"]
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`
}

export function BackupsSection({ deviceId, refreshKey }: BackupsSectionProps) {
  const { canManageDevices } = useAuth()
  const [backups, setBackups] = useState<Backup[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [settings, setSettings] = useState<Settings | null>(null)

  // View backup state
  const [viewingBackup, setViewingBackup] = useState<BackupDetail | null>(null)
  const [expandedId, setExpandedId] = useState<number | null>(null)
  const [viewLoading, setViewLoading] = useState(false)
  const [copied, setCopied] = useState(false)

  // Push to GitHub state
  const [pushingId, setPushingId] = useState<number | null>(null)
  const [pushResult, setPushResult] = useState<{ id: number; success: boolean; message: string } | null>(null)

  // Delete state
  const [deletingId, setDeletingId] = useState<number | null>(null)

  const fetchBackups = async () => {
    try {
      setError(null)
      const response = await api.getBackups(deviceId)
      setBackups(response.backups)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load backups")
    } finally {
      setLoading(false)
    }
  }

  const fetchSettings = async () => {
    try {
      const s = await api.getSettings()
      setSettings(s)
    } catch {
      // Settings might fail if not authenticated, that's ok
    }
  }

  useEffect(() => {
    fetchBackups()
    fetchSettings()
  }, [deviceId, refreshKey])

  const handleCreateBackup = async () => {
    try {
      setCreating(true)
      setError(null)
      await api.createBackup(deviceId)
      await fetchBackups()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create backup")
    } finally {
      setCreating(false)
    }
  }

  const handleViewBackup = async (backupId: number) => {
    try {
      setExpandedId(backupId)
      setViewLoading(true)
      const backup = await api.getBackup(backupId)
      setViewingBackup(backup)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load backup")
      setExpandedId(null)
    } finally {
      setViewLoading(false)
    }
  }

  const handleCollapseBackup = () => {
    setExpandedId(null)
    // Delay clearing the data so animation can complete
    setTimeout(() => setViewingBackup(null), 300)
  }

  const handleDownloadBackup = async (backupId: number) => {
    try {
      // Use secure download method (Authorization header instead of URL token)
      await api.downloadBackup(backupId)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to download backup")
    }
  }

  const handleCopyConfig = async () => {
    if (!viewingBackup?.config) return
    try {
      await navigator.clipboard.writeText(viewingBackup.config)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Fallback for older browsers
      const textArea = document.createElement("textarea")
      textArea.value = viewingBackup.config
      document.body.appendChild(textArea)
      textArea.select()
      document.execCommand("copy")
      document.body.removeChild(textArea)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handlePushToGitHub = async (backupId: number) => {
    try {
      setPushingId(backupId)
      setPushResult(null)
      const result = await api.pushBackupToGitHub(backupId)
      setPushResult({ id: backupId, success: result.success, message: result.message })
      if (result.success) {
        // Refresh backups to update git status
        await fetchBackups()
      }
    } catch (err) {
      setPushResult({
        id: backupId,
        success: false,
        message: err instanceof Error ? err.message : "Failed to push",
      })
    } finally {
      setPushingId(null)
    }
  }

  const handleDeleteBackup = async (backupId: number) => {
    if (!confirm("Are you sure you want to delete this backup?")) return

    try {
      setDeletingId(backupId)
      await api.deleteBackup(backupId)
      await fetchBackups()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete backup")
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Archive className="h-6 w-6 text-muted-foreground" />
          <div>
            <h2 className="text-xl font-semibold">Config Backups</h2>
            <p className="text-sm text-muted-foreground">
              Manage configuration backups for this device
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={fetchBackups}
            className="p-2 rounded-md hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {canManageDevices && (
            <button
              onClick={handleCreateBackup}
              disabled={creating}
              className="flex items-center gap-2 px-4 py-2 bg-foreground text-background rounded-lg hover:bg-foreground/90 transition-colors disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Create Backup</span>
            </button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center gap-2 p-4 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive">
          <AlertCircle className="h-5 w-5 flex-shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      {/* SSH Info */}
      <div className="flex items-center gap-2 p-4 bg-muted/50 border border-border rounded-lg">
        <Info className="h-5 w-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">
          Backups require SSH access to the device. Uses API credentials if SSH is not configured separately.
        </p>
      </div>

      {/* GitHub Info */}
      {settings && !settings.github_enabled && canManageDevices && (
        <div className="flex items-center gap-2 p-4 bg-muted/50 border border-border rounded-lg">
          <Github className="h-5 w-5 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">
            GitHub sync is not configured.{" "}
            <a href="/settings" className="text-foreground hover:underline">
              Configure in Settings
            </a>{" "}
            to enable pushing backups to a Git repository.
          </p>
        </div>
      )}

      {/* Backups List */}
      {backups.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-48 bg-card rounded-lg gap-4 border border-border">
          <Archive className="h-12 w-12 text-muted-foreground/50" />
          <div className="text-center">
            <p className="text-muted-foreground">No backups yet</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              Create your first backup to get started
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-card rounded-lg border border-border overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-[1fr_100px_80px_100px_120px] bg-muted/30 text-left text-sm text-muted-foreground">
            <div className="px-4 py-3 font-medium">Date</div>
            <div className="px-4 py-3 font-medium">Version</div>
            <div className="px-4 py-3 font-medium">Size</div>
            <div className="px-4 py-3 font-medium">Git</div>
            <div className="px-4 py-3 font-medium text-right">Actions</div>
          </div>

          {/* Rows */}
          <div className="divide-y divide-border">
            {backups.map((backup) => {
              const isExpanded = expandedId === backup.id
              const hasContent = viewingBackup?.id === backup.id
              return (
                <div key={backup.id}>
                  {/* Row */}
                  <div
                    className={`grid grid-cols-[1fr_100px_80px_100px_120px] transition-colors cursor-pointer ${
                      isExpanded ? "bg-muted/50" : "hover:bg-muted/20"
                    }`}
                    onClick={() => {
                      if (isExpanded) {
                        handleCollapseBackup()
                      } else {
                        handleViewBackup(backup.id)
                      }
                    }}
                  >
                    <div className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <span className="text-sm">
                            {new Date(backup.created_at).toLocaleString()}
                          </span>
                          <span className="text-xs text-muted-foreground ml-2">
                            ({formatDistanceToNow(new Date(backup.created_at), { addSuffix: true })})
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="px-4 py-3 text-sm">{backup.version}</div>
                    <div className="px-4 py-3 text-sm text-muted-foreground">
                      {formatBytes(backup.size_bytes)}
                    </div>
                    <div className="px-4 py-3">
                      {backup.git_pushed ? (
                        <div className="flex items-center gap-2 text-sm text-foreground">
                          <Check className="h-4 w-4" />
                          <span className="font-mono text-xs">
                            {backup.git_commit_sha?.slice(0, 7)}
                          </span>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">-</span>
                      )}
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        {/* Download */}
                        <button
                          onClick={() => handleDownloadBackup(backup.id)}
                          className="p-2 rounded-md hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors"
                          title="Download .rsc file"
                        >
                          <Download className="h-4 w-4" />
                        </button>

                        {/* Push to GitHub */}
                        {canManageDevices && settings?.github_enabled && !backup.git_pushed && (
                          <button
                            onClick={() => handlePushToGitHub(backup.id)}
                            disabled={pushingId === backup.id}
                            className="p-2 rounded-md hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                            title="Push to GitHub"
                          >
                            {pushingId === backup.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Github className="h-4 w-4" />
                            )}
                          </button>
                        )}

                        {/* Delete */}
                        {canManageDevices && (
                          <button
                            onClick={() => handleDeleteBackup(backup.id)}
                            disabled={deletingId === backup.id}
                            className="p-2 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors disabled:opacity-50"
                            title="Delete backup"
                          >
                            {deletingId === backup.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expanded Config Viewer */}
                  <div
                    className={`grid transition-all duration-300 ease-in-out ${
                      isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="overflow-hidden">
                      {/* Loading state */}
                      {isExpanded && viewLoading && (
                        <div className="border-t border-border bg-muted/20 px-4 py-8 flex items-center justify-center">
                          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                          <span className="ml-2 text-sm text-muted-foreground">Loading configuration...</span>
                        </div>
                      )}
                      {/* Content */}
                      {hasContent && viewingBackup && !viewLoading && (
                        <div className="border-t border-border bg-muted/20">
                          {/* Toolbar */}
                          <div className="px-4 py-2 border-b border-border flex items-center justify-between bg-muted/30">
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <span>{viewingBackup.config.split("\n").length} lines</span>
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={handleCopyConfig}
                                className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                                title="Copy to clipboard"
                              >
                                {copied ? (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-foreground" />
                                    <span className="text-foreground">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="h-3.5 w-3.5" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              <button
                                onClick={() => handleDownloadBackup(viewingBackup.id)}
                                className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                                title="Download .rsc file"
                              >
                                <Download className="h-3.5 w-3.5" />
                                <span>Download</span>
                              </button>
                              {canManageDevices && settings?.github_enabled && !viewingBackup.git_pushed && (
                                <button
                                  onClick={() => handlePushToGitHub(viewingBackup.id)}
                                  disabled={pushingId === viewingBackup.id}
                                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground disabled:opacity-50"
                                  title="Push to GitHub"
                                >
                                  {pushingId === viewingBackup.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Github className="h-3.5 w-3.5" />
                                  )}
                                  <span>Push</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Config Content */}
                          <div>
                            <div className="flex">
                              {/* Line Numbers */}
                              <div className="flex-shrink-0 py-3 pl-3 pr-2 text-right select-none bg-muted/10 border-r border-border sticky left-0">
                                {viewingBackup.config.split("\n").map((_, i) => (
                                  <div key={i} className="font-mono text-xs text-muted-foreground/50 leading-5">
                                    {i + 1}
                                  </div>
                                ))}
                              </div>
                              {/* Code */}
                              <pre className="flex-1 py-3 px-3 font-mono text-sm leading-5 overflow-x-auto">
                                {viewingBackup.config.split("\n").map((line, i) => (
                                  <div
                                    key={i}
                                    className={`${
                                      line.startsWith("#") ? "text-muted-foreground" : ""
                                    } ${line.startsWith("/") ? "text-foreground font-medium" : ""}`}
                                  >
                                    {line || " "}
                                  </div>
                                ))}
                              </pre>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

    </div>
  )
}
