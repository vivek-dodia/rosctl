"use client"

import { useState, useEffect } from "react"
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
import { api, Device, DeviceUpdate } from "@/lib/api"

interface EditDeviceDialogProps {
  device: Device | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeviceUpdated?: () => void
}

export function EditDeviceDialog({ device, open, onOpenChange, onDeviceUpdated }: EditDeviceDialogProps) {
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

  // Load device data when dialog opens
  useEffect(() => {
    if (device && open) {
      setHost(device.host)
      setApiPort(device.api_port.toString())
      setApiSsl(device.api_ssl)
      setApiUser(device.api_user)
      setApiPassword("") // Don't show existing password
      setEnableTerminal(device.terminal_enabled)
      setSshPort(device.ssh_port.toString())
      setSshUser(device.ssh_user || "")
      setSshPassword("") // Don't show existing password
      setName(device.name || "")
      setGroup(device.group || "")
      setError(null)
      setTestResult(null)
    }
  }, [device, open])

  const handleClose = () => {
    setError(null)
    setTestResult(null)
    onOpenChange(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!device) return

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

      // Build update data - only include changed fields
      const updateData: DeviceUpdate = {}

      if (host.trim() !== device.host) updateData.host = host.trim()
      if (parseInt(apiPort) !== device.api_port) updateData.api_port = parseInt(apiPort) || 8728
      if (apiSsl !== device.api_ssl) updateData.api_ssl = apiSsl
      if (apiUser.trim() !== device.api_user) updateData.api_user = apiUser.trim()
      if (apiPassword) updateData.api_password = apiPassword
      if (name.trim() !== (device.name || "")) updateData.name = name.trim() || undefined
      if (group.trim() !== (device.group || "")) updateData.group = group.trim() || undefined

      // Handle SSH settings
      const newSshPort = parseInt(sshPort) || 22
      if (newSshPort !== device.ssh_port) updateData.ssh_port = newSshPort
      if (sshUser.trim() !== (device.ssh_user || "")) updateData.ssh_user = sshUser.trim() || undefined

      // Handle SSH password changes
      if (enableTerminal) {
        // If enabling terminal, set SSH password (use provided or fall back to API password)
        if (sshPassword) {
          updateData.ssh_password = sshPassword
        } else if (!device.terminal_enabled && apiPassword) {
          // Newly enabling terminal, use API password if no SSH password provided
          updateData.ssh_password = apiPassword
        } else if (!device.terminal_enabled) {
          // Newly enabling terminal but no password - need one
          throw new Error("Password is required to enable SSH Terminal")
        }
      } else if (device.terminal_enabled) {
        // Disabling terminal - clear SSH password
        updateData.ssh_password = ""
      }

      await api.updateDevice(device.id, updateData)

      // Test connection after update
      setTesting(true)
      setLoading(false)

      try {
        const result = await api.testDeviceConnection(device.id)
        setTestResult(result)

        // Wait a moment to show success, then close
        if (result.success) {
          setTimeout(() => {
            handleClose()
            onDeviceUpdated?.()
          }, 1500)
        } else {
          onDeviceUpdated?.()
        }
      } catch {
        setTestResult({ success: false, message: "Connection test failed" })
        onDeviceUpdated?.()
      } finally {
        setTesting(false)
      }
      return
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update device")
    } finally {
      setLoading(false)
    }
  }

  if (!device) return null

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-[#0D0D0D] border-[#333] sm:max-w-[425px] max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-white">Edit Device</DialogTitle>
          <DialogDescription className="text-gray-400">
            Update device settings. Leave password fields empty to keep existing passwords.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="grid gap-4 py-4 overflow-y-auto pr-2">
            {/* Host/IP */}
            <div className="grid gap-2">
              <Label htmlFor="edit-host" className="text-white">
                Host / IP Address <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-host"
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
                <Label htmlFor="edit-apiPort" className="text-white">
                  API Port
                </Label>
                <Input
                  id="edit-apiPort"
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

            {/* Username */}
            <div className="grid gap-2">
              <Label htmlFor="edit-apiUser" className="text-white">
                API Username <span className="text-red-500">*</span>
              </Label>
              <Input
                id="edit-apiUser"
                placeholder="admin"
                value={apiUser}
                onChange={(e) => setApiUser(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
            </div>

            {/* Password */}
            <div className="grid gap-2">
              <Label htmlFor="edit-apiPassword" className="text-white">
                API Password
              </Label>
              <Input
                id="edit-apiPassword"
                type="password"
                placeholder="Leave empty to keep current"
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
                  <Label htmlFor="edit-sshUser" className="text-white">
                    SSH Username
                  </Label>
                  <Input
                    id="edit-sshUser"
                    placeholder="Leave empty to use API username"
                    value={sshUser}
                    onChange={(e) => setSshUser(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="edit-sshPassword" className="text-white">
                    SSH Password
                  </Label>
                  <Input
                    id="edit-sshPassword"
                    type="password"
                    placeholder={device.terminal_enabled ? "Leave empty to keep current" : "Leave empty to use API password"}
                    value={sshPassword}
                    onChange={(e) => setSshPassword(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>

                <div className="grid gap-2">
                  <Label htmlFor="edit-sshPort" className="text-white">
                    SSH Port
                  </Label>
                  <Input
                    id="edit-sshPort"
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
              <Label htmlFor="edit-name" className="text-white">
                Device Name
              </Label>
              <Input
                id="edit-name"
                placeholder="e.g., Core Router 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
            </div>

            {/* Group (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="edit-group" className="text-white">
                Group
              </Label>
              <Input
                id="edit-group"
                placeholder="e.g., Production"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                disabled={loading}
              />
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
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading || testing || testResult?.success}
              className="bg-foreground text-white hover:bg-[#00A0CC]"
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : testing ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Testing...
                </>
              ) : testResult?.success ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Saved!
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
