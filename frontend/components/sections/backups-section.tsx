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
  X,
  Eye,
  Loader2,
  Plus,
  ExternalLink,
  Info,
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

  // View backup modal state
  const [viewingBackup, setViewingBackup] = useState<BackupDetail | null>(null)
  const [viewLoading, setViewLoading] = useState(false)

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
      setViewLoading(true)
      const backup = await api.getBackup(backupId)
      setViewingBackup(backup)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load backup")
    } finally {
      setViewLoading(false)
    }
  }

  const handleDownloadBackup = (backupId: number) => {
    const url = api.getBackupDownloadUrl(backupId)
    window.open(url, "_blank")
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
        <div className="flex flex-col items-center justify-center h-48 bg-card rounded-lg gap-4">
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
          <table className="w-full">
            <thead className="bg-muted/30">
              <tr className="text-left text-sm text-muted-foreground">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Version</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Git</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {backups.map((backup) => (
                <tr key={backup.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3">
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
                  </td>
                  <td className="px-4 py-3 text-sm">{backup.version}</td>
                  <td className="px-4 py-3 text-sm text-muted-foreground">
                    {formatBytes(backup.size_bytes)}
                  </td>
                  <td className="px-4 py-3">
                    {backup.git_pushed ? (
                      <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                        <Check className="h-4 w-4" />
                        <span className="font-mono text-xs">
                          {backup.git_commit_sha?.slice(0, 7)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-sm text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      {/* View */}
                      <button
                        onClick={() => handleViewBackup(backup.id)}
                        className="p-2 rounded-md hover:bg-foreground/5 text-muted-foreground hover:text-foreground transition-colors"
                        title="View config"
                      >
                        <Eye className="h-4 w-4" />
                      </button>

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

                    {/* Push result toast */}
                    {pushResult?.id === backup.id && (
                      <div
                        className={`absolute right-4 mt-2 p-2 rounded-md text-sm shadow-lg ${
                          pushResult.success
                            ? "bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-200"
                            : "bg-destructive/10 text-destructive"
                        }`}
                      >
                        {pushResult.message}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* View Backup Modal */}
      {viewingBackup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-card border border-border rounded-lg shadow-xl max-w-4xl w-full max-h-[90vh] flex flex-col m-4">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 border-b border-border">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-muted-foreground" />
                <div>
                  <h3 className="font-semibold">Backup Configuration</h3>
                  <p className="text-sm text-muted-foreground">
                    {new Date(viewingBackup.created_at).toLocaleString()} - v{viewingBackup.version}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDownloadBackup(viewingBackup.id)}
                  className="flex items-center gap-2 px-3 py-1.5 text-sm border border-border rounded-md hover:bg-muted/50 transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Download
                </button>
                <button
                  onClick={() => setViewingBackup(null)}
                  className="p-2 rounded-md hover:bg-muted/50 text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="flex-1 overflow-auto p-4">
              <pre className="bg-muted/30 p-4 rounded-lg font-mono text-sm whitespace-pre-wrap overflow-x-auto">
                {viewingBackup.config}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* View Loading Overlay */}
      {viewLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm">
          <div className="bg-card p-6 rounded-lg flex items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin" />
            <span>Loading backup...</span>
          </div>
        </div>
      )}
    </div>
  )
}
