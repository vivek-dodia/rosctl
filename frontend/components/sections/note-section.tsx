"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, StickyNote, Eye, EyeOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"

interface SystemNote {
  note?: string
  show_at_login?: string
}

interface NoteSectionProps {
  deviceId: number
  refreshKey?: number
}

export function NoteSection({ deviceId }: NoteSectionProps) {
  const [note, setNote] = useState<SystemNote | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/system/note/print")
      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data[0] : result.data
        setNote(data as SystemNote)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch system note")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
    onRefresh: () => fetchData(false),
  })

  useEffect(() => {
    fetchData(true)
  }, [fetchData])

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
        <Button variant="outline" size="sm" onClick={() => fetchData(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  const showAtLogin = note?.show_at_login === "true" || note?.show_at_login === "yes"
  const hasNote = note?.note && note.note.trim() !== ""

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          System Note
        </h2>
        <Button variant="outline" size="sm" onClick={() => fetchData(false)} disabled={isRefreshing}>
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
          {isRefreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </div>

      <div className="bg-card rounded-lg p-4">
        <div className="flex items-center gap-3 mb-4">
          <StickyNote className="h-5 w-5 text-yellow-400" />
          <span className="font-medium text-foreground">Message of the Day</span>
          <div className="ml-auto flex items-center gap-2">
            {showAtLogin ? (
              <Eye className="h-4 w-4 text-foreground" />
            ) : (
              <EyeOff className="h-4 w-4 text-muted-foreground" />
            )}
            <span className={`text-sm ${showAtLogin ? "text-foreground" : "text-muted-foreground"}`}>
              {showAtLogin ? "Shown at login" : "Hidden at login"}
            </span>
          </div>
        </div>

        {hasNote ? (
          <div className="p-4 bg-secondary rounded-lg">
            <pre className="text-sm text-foreground whitespace-pre-wrap font-mono">
              {note?.note}
            </pre>
          </div>
        ) : (
          <div className="p-4 bg-secondary rounded-lg text-center text-muted-foreground">
            <p>No system note configured</p>
            <p className="text-sm mt-1">Add a note to display important information to users</p>
          </div>
        )}
      </div>
    </div>
  )
}
