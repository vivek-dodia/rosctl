"use client"

import { useState } from "react"
import { Loader2, CheckCircle2, Terminal } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, DeviceCreate } from "@/lib/api"

interface AddDeviceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeviceAdded?: () => void
}

export function AddDeviceDialog({ open, onOpenChange, onDeviceAdded }: AddDeviceDialogProps) {
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; identity?: string } | null>(null)

  // Form state
  const [host, setHost] = useState("")
  const [apiPort, setApiPort] = useState("8728")
  const [apiSsl, setApiSsl] = useState(false)
  const [apiUser, setApiUser] = useState("")
  const [apiPassword, setApiPassword] = useState("")
  const [enableTerminal, setEnableTerminal] = useState(false)
  const [sshPort, setSshPort] = useState("22")
  const [sshUser, setSshUser] = useState("")
  const [sshPassword, setSshPassword] = useState("")
  const [name, setName] = useState("")
  const [group, setGroup] = useState("")

  const resetForm = () => {
    setHost("")
    setApiPort("8728")
    setApiSsl(false)
    setApiUser("")
    setApiPassword("")
    setEnableTerminal(false)
    setSshPort("22")
    setSshUser("")
    setSshPassword("")
    setName("")
    setGroup("")
    setError(null)
    setTestResult(null)
  }

  const handleClose = () => {
    resetForm()
    onOpenChange(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      // Validate required fields
      if (!host.trim()) {
        throw new Error("Host/IP is required")
      }
      if (!apiUser.trim()) {
        throw new Error("Username is required")
      }
      if (enableTerminal && !sshPassword && !apiPassword) {
        throw new Error("Password is required when SSH Terminal is enabled")
      }

      // If terminal is enabled, use SSH password if provided, otherwise fall back to API password
      const effectiveSshPassword = enableTerminal
        ? (sshPassword || apiPassword || undefined)
        : undefined

      const deviceData: DeviceCreate = {
        host: host.trim(),
        api_port: parseInt(apiPort) || 8728,
        api_ssl: apiSsl,
        api_user: apiUser.trim(),
        api_password: apiPassword || undefined,
        ssh_port: enableTerminal ? (parseInt(sshPort) || 22) : undefined,
        ssh_user: enableTerminal ? (sshUser.trim() || undefined) : undefined,
        ssh_password: effectiveSshPassword,
        name: name.trim() || undefined,
        group: group.trim() || undefined,
      }

      const device = await api.createDevice(deviceData)

      // Auto-test connection after adding
      setTesting(true)
      setLoading(false)

      try {
        const result = await api.testDeviceConnection(device.id)
        setTestResult(result)

        // Wait a moment to show success, then close
        if (result.success) {
          setTimeout(() => {
            handleClose()
            onDeviceAdded?.()
          }, 1500)
        } else {
          // Still close and refresh, device was added even if test failed
          onDeviceAdded?.()
        }
      } catch {
        // Test failed but device was added
        setTestResult({ success: false, message: "Connection test failed" })
        onDeviceAdded?.()
      } finally {
        setTesting(false)
      }
      return
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add device")
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-[#0D0D0D] border-[#333] sm:max-w-[425px] max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-white">Add Device</DialogTitle>
          <DialogDescription className="text-gray-400">
            Add a new RouterOS device to manage. API service must be enabled on the device.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="grid gap-4 py-4 overflow-y-auto pr-2">
            {/* Host/IP */}
            <div className="grid gap-2">
              <Label htmlFor="host" className="text-white">
                Host / IP Address <span className="text-red-500">*</span>
              </Label>
              <Input
                id="host"
                placeholder="192.168.1.1 or router.example.com"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
            </div>

            {/* API Port and SSL */}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="apiPort" className="text-white">
                  API Port
                </Label>
                <Input
                  id="apiPort"
                  type="number"
                  placeholder="8728"
                  value={apiPort}
                  onChange={(e) => setApiPort(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-white">SSL</Label>
                <button
                  type="button"
                  onClick={() => {
                    setApiSsl(!apiSsl)
                    setApiPort(apiSsl ? "8728" : "8729")
                  }}
                  className={`h-10 px-4 rounded-md border transition-colors ${
                    apiSsl
                      ? "bg-foreground/20 border-foreground text-foreground"
                      : "bg-[#1A1A1A] border-[#333] text-gray-400"
                  }`}
                  disabled={loading}
                >
                  {apiSsl ? "SSL Enabled" : "SSL Disabled"}
                </button>
              </div>
            </div>
            <p className="text-xs text-gray-500 -mt-2">Default: 8728 (non-SSL) or 8729 (SSL)</p>

            {/* Username */}
            <div className="grid gap-2">
              <Label htmlFor="apiUser" className="text-white">
                API Username <span className="text-red-500">*</span>
              </Label>
              <Input
                id="apiUser"
                placeholder="admin"
                value={apiUser}
                onChange={(e) => setApiUser(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
            </div>

            {/* Password */}
            <div className="grid gap-2">
              <Label htmlFor="apiPassword" className="text-white">
                API Password
              </Label>
              <Input
                id="apiPassword"
                type="password"
                placeholder="Enter password"
                value={apiPassword}
                onChange={(e) => setApiPassword(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
            </div>

            {/* Enable Terminal Toggle */}
            <div className="grid gap-2 pt-2 border-t border-[#333]">
              <button
                type="button"
                onClick={() => setEnableTerminal(!enableTerminal)}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                  enableTerminal
                    ? "bg-foreground/10 border-foreground text-foreground"
                    : "bg-[#1A1A1A] border-[#333] text-gray-400 hover:border-[#444]"
                }`}
                disabled={loading}
              >
                <Terminal className="h-5 w-5" />
                <div className="flex-1 text-left">
                  <div className="font-medium">Enable SSH Terminal</div>
                  <div className="text-xs opacity-70">Allow full terminal access via SSH</div>
                </div>
                <div className={`w-10 h-6 rounded-full transition-colors ${enableTerminal ? "bg-foreground" : "bg-[#333]"}`}>
                  <div className={`w-5 h-5 rounded-full bg-white mt-0.5 transition-transform ${enableTerminal ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                </div>
              </button>
            </div>

            {/* SSH Settings (shown when terminal enabled) */}
            {enableTerminal && (
              <div className="grid gap-4 p-4 bg-[#1A1A1A]/50 rounded-lg border border-[#333]">
                <div className="grid gap-2">
                  <Label htmlFor="sshUser" className="text-white">
                    SSH Username
                  </Label>
                  <Input
                    id="sshUser"
                    placeholder="Leave empty to use API username"
                    value={sshUser}
                    onChange={(e) => setSshUser(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="sshPassword" className="text-white">
                    SSH Password
                  </Label>
                  <Input
                    id="sshPassword"
                    type="password"
                    placeholder="Leave empty to use API password"
                    value={sshPassword}
                    onChange={(e) => setSshPassword(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="sshPort" className="text-white">
                    SSH Port
                  </Label>
                  <Input
                    id="sshPort"
                    type="number"
                    placeholder="22"
                    value={sshPort}
                    onChange={(e) => setSshPort(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>
              </div>
            )}

            {/* Device Name (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="name" className="text-white">
                Device Name
              </Label>
              <Input
                id="name"
                placeholder="e.g., Core Router 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
              <p className="text-xs text-gray-500">Optional display name</p>
            </div>

            {/* Group (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="group" className="text-white">
                Group
              </Label>
              <Input
                id="group"
                placeholder="e.g., Production"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
              <p className="text-xs text-gray-500">Optional group for organization</p>
            </div>

            {/* Error message */}
            {error && (
              <div className="text-red-500 text-sm bg-red-500/10 p-3 rounded-lg">
                {error}
              </div>
            )}

            {/* Test result */}
            {testResult && (
              <div
                className={`text-sm p-3 rounded-lg ${
                  testResult.success
                    ? "text-green-500 bg-green-500/10"
                    : "text-yellow-500 bg-yellow-500/10"
                }`}
              >
                {testResult.success ? (
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Connected! Identity: {testResult.identity || "Unknown"}</span>
                  </div>
                ) : (
                  <span>{testResult.message}</span>
                )}
              </div>
            )}

            {/* Testing state */}
            {testing && (
              <div className="text-foreground text-sm bg-foreground/10 p-3 rounded-lg flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Testing connection...</span>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={handleClose}
              disabled={loading || testing}
              className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
            >
              {testResult?.success ? "Close" : "Cancel"}
            </Button>
            <Button
              type="submit"
              disabled={loading || testing || testResult?.success}
              className="bg-foreground text-white hover:bg-[#00A0CC]"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Adding...
                </>
              ) : testing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Testing...
                </>
              ) : testResult?.success ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Added!
                </>
              ) : (
                "Add Device"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
