"use client"

import { useState } from "react"
import { Loader2, Power, RefreshCw, AlertTriangle, CheckCircle, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { api } from "@/lib/api"

interface SystemRebootSectionProps {
  deviceId: number
  refreshKey?: number
}

export function SystemRebootSection({ deviceId }: SystemRebootSectionProps) {
  const [rebootDialogOpen, setRebootDialogOpen] = useState(false)
  const [shutdownDialogOpen, setShutdownDialogOpen] = useState(false)
  const [rebootLoading, setRebootLoading] = useState(false)
  const [shutdownLoading, setShutdownLoading] = useState(false)
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null)

  const handleReboot = async () => {
    setRebootLoading(true)
    setResult(null)
    try {
      const response = await api.rebootDevice(deviceId)
      setResult({ success: response.success, message: response.message })
      setRebootDialogOpen(false)
    } catch (err) {
      setResult({ success: false, message: err instanceof Error ? err.message : "Failed to reboot device" })
      setRebootDialogOpen(false)
    } finally {
      setRebootLoading(false)
    }
  }

  const handleShutdown = async () => {
    setShutdownLoading(true)
    setResult(null)
    try {
      const response = await api.shutdownDevice(deviceId)
      setResult({ success: response.success, message: response.message })
      setShutdownDialogOpen(false)
    } catch (err) {
      setResult({ success: false, message: err instanceof Error ? err.message : "Failed to shutdown device" })
      setShutdownDialogOpen(false)
    } finally {
      setShutdownLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">System Reboot</h2>
      </div>

      <div className="bg-card rounded-lg overflow-hidden">
        {/* Warning banner */}
        <div className="flex items-start gap-3 p-4 border-b border-border bg-secondary/30">
          <AlertTriangle className="h-5 w-5 text-muted-foreground flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm text-muted-foreground">
              Reboot and shutdown operations will interrupt all network services on this device.
              Make sure you have physical access to the device before performing a shutdown.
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
                  disabled={rebootLoading || shutdownLoading}
                  onClick={() => setRebootDialogOpen(true)}
                >
                  {rebootLoading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  {rebootLoading ? "Rebooting..." : "Reboot"}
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
                  disabled={rebootLoading || shutdownLoading}
                  onClick={() => setShutdownDialogOpen(true)}
                >
                  {shutdownLoading ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Power className="h-4 w-4 mr-2" />
                  )}
                  {shutdownLoading ? "Shutting down..." : "Shutdown"}
                </Button>
              </td>
            </tr>
          </tbody>
        </table>

        {/* CLI Commands */}
        <div className="p-4 border-t border-border bg-secondary/30">
          <h4 className="text-sm font-medium text-foreground mb-3">CLI Commands</h4>
          <div className="flex gap-4">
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

      {/* Reboot Confirmation Dialog */}
      <AlertDialog open={rebootDialogOpen} onOpenChange={setRebootDialogOpen}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Confirm Reboot</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              Are you sure you want to reboot this device? All active connections will be
              dropped and the device will be unavailable for 30-60 seconds during restart.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={rebootLoading}
              className="bg-secondary text-foreground hover:bg-secondary/80"
            >
              Cancel
            </AlertDialogCancel>
            <Button
              onClick={handleReboot}
              disabled={rebootLoading}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {rebootLoading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Rebooting...
                </>
              ) : (
                "Yes, Reboot"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Shutdown Confirmation Dialog */}
      <AlertDialog open={shutdownDialogOpen} onOpenChange={setShutdownDialogOpen}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-muted-foreground" />
              Confirm Shutdown
            </AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              <span className="font-semibold text-foreground">Warning:</span> Are you sure you want to
              shut down this device? The device will be completely powered off and you will need
              physical access to turn it back on.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              disabled={shutdownLoading}
              className="bg-secondary text-foreground hover:bg-secondary/80"
            >
              Cancel
            </AlertDialogCancel>
            <Button
              onClick={handleShutdown}
              disabled={shutdownLoading}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {shutdownLoading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Shutting down...
                </>
              ) : (
                "Yes, Shutdown"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
