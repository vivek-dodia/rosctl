"use client"

import { useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { GitBranch, Settings2, ExternalLink } from "lucide-react"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useStaging } from "@/contexts/staging-context"
import { useAuth } from "@/contexts/auth-context"

export function StagingModeToggle() {
  const params = useParams()
  const router = useRouter()
  const deviceId = params.id as string
  const { canManageDevices } = useAuth()
  const {
    stagingEnabled,
    requireDifferentApprover,
    pendingCount,
    approvedCount,
    settingsLoading,
    toggleStaging,
    updateSettings,
  } = useStaging()
  const [isOpen, setIsOpen] = useState(false)

  if (settingsLoading) {
    return null
  }

  return (
    <div className="flex items-center gap-2">
      <Popover open={isOpen} onOpenChange={setIsOpen}>
        <PopoverTrigger asChild>
          <Button
            variant={stagingEnabled ? "default" : "outline"}
            size="sm"
            className="gap-2"
          >
            <GitBranch className="h-4 w-4" />
            <span className="hidden sm:inline">Staging</span>
            {stagingEnabled && (pendingCount > 0 || approvedCount > 0) && (
              <span className="ml-1 inline-flex h-5 min-w-5 px-1 items-center justify-center rounded-full bg-primary-foreground text-primary text-xs font-medium">
                {(pendingCount + approvedCount) > 99 ? "99+" : pendingCount + approvedCount}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-80" align="end">
          <div className="space-y-4">
            <div className="space-y-2">
              <h4 className="font-medium leading-none">Staging Mode</h4>
              <p className="text-sm text-muted-foreground">
                Queue configuration changes for review before applying them.
              </p>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Label htmlFor="staging-enabled" className="text-sm">
                  Enable Staging
                </Label>
                <Switch
                  id="staging-enabled"
                  checked={stagingEnabled}
                  onCheckedChange={toggleStaging}
                  disabled={!canManageDevices}
                />
              </div>

              {stagingEnabled && (
                <div className="flex items-center justify-between">
                  <Label htmlFor="require-approver" className="text-sm">
                    Require Different Approver
                  </Label>
                  <Switch
                    id="require-approver"
                    checked={requireDifferentApprover}
                    onCheckedChange={(checked) =>
                      updateSettings({ staging_require_different_approver: checked })
                    }
                    disabled={!canManageDevices}
                  />
                </div>
              )}
            </div>

            {stagingEnabled && (
              <div className="pt-2 border-t space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Pending</span>
                  <span className="font-medium">{pendingCount}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Ready to Execute</span>
                  <span className="font-medium text-green-600">{approvedCount}</span>
                </div>
              </div>
            )}

            {stagingEnabled && (
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  setIsOpen(false)
                  router.push(`/devices/${deviceId}/staging`)
                }}
              >
                <ExternalLink className="h-4 w-4 mr-2" />
                Review & Execute Changes
              </Button>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
