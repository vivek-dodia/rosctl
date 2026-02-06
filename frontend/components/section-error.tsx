"use client"

import { PackageX, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

interface SectionErrorProps {
  error: string
  onRetry: () => void
}

function isFeatureUnavailable(error: string): boolean {
  const lower = error.toLowerCase()
  return lower.includes("not available") || lower.includes("not installed") || lower.includes("not supported")
}

export function SectionError({ error, onRetry }: SectionErrorProps) {
  if (isFeatureUnavailable(error)) {
    return (
      <div className="bg-muted/50 border border-border rounded-lg p-6 text-center">
        <PackageX className="h-10 w-10 mx-auto mb-3 text-muted-foreground" />
        <p className="font-medium text-muted-foreground mb-1">Feature not available</p>
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    )
  }

  return (
    <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
      <p className="text-red-500 mb-4">{error}</p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="h-4 w-4 mr-2" />
        Retry
      </Button>
    </div>
  )
}
