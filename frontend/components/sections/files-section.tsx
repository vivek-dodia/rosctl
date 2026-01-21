"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, File, FileText, FolderArchive, Image, FileCode } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface FileEntry {
  _index?: string
  name?: string
  type?: string
  size?: string
  creation_time?: string
  contents?: string
}

interface FilesSectionProps {
  deviceId: number
  refreshKey?: number
}

function formatSize(bytes: string | undefined): string {
  if (!bytes) return "-"
  const num = parseInt(bytes, 10)
  if (isNaN(num)) return bytes
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  if (num < 1024 * 1024 * 1024) return `${(num / 1024 / 1024).toFixed(1)} MB`
  return `${(num / 1024 / 1024 / 1024).toFixed(1)} GB`
}

function getFileIcon(name: string = "", type: string = "") {
  if (type === "directory") return <FolderArchive className="h-4 w-4 text-yellow-500" />
  if (name.endsWith(".rsc") || name.endsWith(".script")) return <FileCode className="h-4 w-4 text-foreground" />
  if (name.endsWith(".backup") || name.endsWith(".tar")) return <FolderArchive className="h-4 w-4 text-muted-foreground" />
  if (name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".gif")) return <Image className="h-4 w-4 text-foreground" />
  if (name.endsWith(".txt") || name.endsWith(".log")) return <FileText className="h-4 w-4 text-muted-foreground" />
  return <File className="h-4 w-4 text-muted-foreground" />
}

export function FilesSection({ deviceId }: FilesSectionProps) {
  const [files, setFiles] = useState<FileEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchFiles = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/file/print")
      if (result.success && result.data) {
        setFiles(result.data as FileEntry[])
      } else {
        setError(result.error || "Failed to fetch files")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch files")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 30000,
    onRefresh: () => fetchFiles(false),
  })

  useEffect(() => {
    fetchFiles(true)
  }, [fetchFiles])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
        <p className="text-red-500 mb-4">{error}</p>
        <Button variant="outline" size="sm" onClick={() => fetchFiles(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Files ({files.length})</h2>
        <Button variant="outline" size="sm" onClick={() => fetchFiles(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-muted-foreground text-sm border-b border-border">
                <th className="p-4 text-left font-medium w-12">#</th>
                <th className="p-4 text-left font-medium">Name</th>
                <th className="p-4 text-left font-medium">Type</th>
                <th className="p-4 text-left font-medium">Size</th>
                <th className="p-4 text-left font-medium">Created</th>
              </tr>
            </thead>
            <tbody>
              {files.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-muted-foreground">
                    No files found
                  </td>
                </tr>
              ) : (
                files.map((file, idx) => (
                  <tr
                    key={`${file.name}-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary transition-colors"
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{file._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {getFileIcon(file.name, file.type)}
                        <span className="text-sm font-medium text-foreground">{file.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{file.type || "file"}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{formatSize(file.size)}</span>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{file.creation_time || "-"}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
