"use client"

import { GitBranch } from "lucide-react"
import Link from "next/link"
import { Badge } from "@/components/ui/badge"
import { useStaging } from "@/contexts/staging-context"

interface StagedChangesBadgeProps {
  deviceId: number
  showLabel?: boolean
  className?: string
}

export function StagedChangesBadge({
  deviceId,
  showLabel = false,
  className = "",
}: StagedChangesBadgeProps) {
  const { stagingEnabled, pendingCount, settingsLoading } = useStaging()

  if (settingsLoading || !stagingEnabled || pendingCount === 0) {
    return null
  }

  return (
    <Link href={`/devices/${deviceId}/staging`} className={className}>
      <Badge variant="secondary" className="gap-1.5 cursor-pointer hover:bg-secondary/80">
        <GitBranch className="h-3 w-3" />
        {showLabel && <span>Staged</span>}
        <span className="font-semibold">{pendingCount > 99 ? "99+" : pendingCount}</span>
      </Badge>
    </Link>
  )
}
