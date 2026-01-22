"use client"

import { useState } from "react"
import { Loader2, Power, RefreshCw, AlertTriangle, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"

interface SystemRebootSectionProps {
  deviceId: number
  refreshKey?: number
}

type ActionType = "reboot" | "shutdown"

export function SystemRebootSection({ deviceId }: SystemRebootSectionProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [currentAction, setCurrentAction] = useState<ActionType | null>(null)
  const [confirmText, setConfirmText] = useState("")
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null)

  const actionConfig = {
    reboot: {
      title: "Reboot Device",
      description: "This will restart the device. All active connections will be dropped and the device will be unavailable for 30-60 seconds.",
      confirmWord: "reboot",
      icon: RefreshCw,
      buttonText: "Reboot",
      successMessage: "Reboot command sent. Device is restarting.",
    },
    shutdown: {
      title: "Shutdown Device",
      description: "This will completely power off the device. You will need physical access to turn it back on. This action cannot be undone remotely.",
      confirmWord: "shutdown",
      icon: Power,
      buttonText: "Shutdown",
      successMessage: "Shutdown command sent. Device is powering off.",
    },
  }

  const openDialog = (action: ActionType) => {
    setCurrentAction(action)
    setConfirmText("")
    setDialogOpen(true)
  }

  const handleAction = async () => {
    if (!currentAction) return

    const config = actionConfig[currentAction]
    if (confirmText.toLowerCase() !== config.confirmWord) return

    setLoading(true)
    setResult(null)

    try {
      let response
      if (currentAction === "reboot") {
        response = await api.rebootDevice(deviceId)
      } else if (currentAction === "shutdown") {
        response = await api.shutdownDevice(deviceId)
      }

      setResult({
        success: response?.success ?? true,
        message: response?.message ?? config.successMessage,
      })
      setDialogOpen(false)
    } catch (err) {
      // Connection errors during these operations often mean success
      const errorMsg = err instanceof Error ? err.message : "Operation failed"
      if (errorMsg.toLowerCase().includes("connection") || errorMsg.toLowerCase().includes("socket")) {
        setResult({ success: true, message: config.successMessage })
      } else {
        setResult({ success: false, message: errorMsg })
      }
      setDialogOpen(false)
    } finally {
      setLoading(false)
      setConfirmText("")
    }
  }

  const config = currentAction ? actionConfig[currentAction] : null
  const isConfirmValid = config && confirmText.toLowerCase() === config.confirmWord

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Operations</h2>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        {/* Warning banner */}
        <div className="flex items-start gap-3 p-4 border-b border-border bg-secondary/30">
          <AlertTriangle className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-muted-foreground">
              These operations will interrupt network services. Ensure you have appropriate access before proceeding.
            </p>
          </div>
        </div>

        {/* Result message */}
        {result && (
          <div className={`flex items-center gap-3 p-4 border-b border-border ${result.success ? "bg-secondary/50" : "bg-destructive/5"}`}>
            {result.success ? (
              <CheckCircle className="h-5 w-5 text-foreground flex-shrink-0" />
            ) : (
              <XCircle className="h-5 w-5 text-destructive flex-shrink-0" />
            )}
            <p className={`text-sm ${result.success ? "text-foreground" : "text-destructive"}`}>
              {result.message}
            </p>
          </div>
        )}

        {/* Actions table */}
        <table className="w-full">
          <thead>
            <tr className="text-muted-foreground text-sm border-b border-border">
              <th className="p-4 text-left font-medium">Operation</th>
              <th className="p-4 text-left font-medium">Description</th>
              <th className="p-4 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border hover:bg-secondary/50 transition-colors">
              <td className="p-4">
                <div className="flex items-center gap-3">
                  <RefreshCw className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-foreground">Reboot</span>
                </div>
              </td>
              <td className="p-4">
                <p className="text-sm text-muted-foreground">
                  Restart the router gracefully. Services unavailable for 30-60 seconds.
                </p>
              </td>
              <td className="p-4 text-right">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading}
                  onClick={() => openDialog("reboot")}
                >
                  <RefreshCw className="h-4 w-4 mr-2" />
                  Reboot
                </Button>
              </td>
            </tr>
            <tr className="hover:bg-secondary/50 transition-colors">
              <td className="p-4">
                <div className="flex items-center gap-3">
                  <Power className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium text-foreground">Shutdown</span>
                </div>
              </td>
              <td className="p-4">
                <p className="text-sm text-muted-foreground">
                  Power off completely. Physical access required to restart.
                </p>
              </td>
              <td className="p-4 text-right">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={loading}
                  onClick={() => openDialog("shutdown")}
                >
                  <Power className="h-4 w-4 mr-2" />
                  Shutdown
                </Button>
              </td>
            </tr>
          </tbody>
        </table>

        {/* CLI Commands */}
        <div className="p-4 border-t border-border bg-secondary/30">
          <h4 className="text-sm font-medium text-foreground mb-3">CLI Commands</h4>
          <div className="flex flex-wrap gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Reboot:</span>
              <code className="text-xs text-foreground bg-background px-2 py-1 rounded border border-border">
                /system reboot
              </code>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Shutdown:</span>
              <code className="text-xs text-foreground bg-background px-2 py-1 rounded border border-border">
                /system shutdown
              </code>
            </div>
          </div>
        </div>
      </div>

      {/* Type-to-Confirm Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => {
        if (!loading) {
          setDialogOpen(open)
          if (!open) setConfirmText("")
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {config && (
                <>
                  <config.icon className="h-5 w-5 text-muted-foreground" />
                  {config.title}
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              {config?.description}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="p-3 rounded-lg bg-secondary">
              <p className="text-sm text-foreground">
                To confirm, type <code className="px-1.5 py-0.5 bg-background rounded font-mono font-bold">{config?.confirmWord}</code> below:
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirm-input" className="text-sm text-muted-foreground">
                Confirmation
              </Label>
              <Input
                id="confirm-input"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={`Type "${config?.confirmWord}" to confirm`}
                className="bg-secondary border-0 font-mono"
                autoComplete="off"
                autoFocus
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => setDialogOpen(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAction}
              disabled={!isConfirmValid || loading}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  {config && <config.icon className="h-4 w-4 mr-2" />}
                  {config?.buttonText}
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
