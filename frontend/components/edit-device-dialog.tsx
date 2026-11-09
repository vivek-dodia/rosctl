"use client"

import { useState, useEffect, useRef } from "react"
import { DEVICE_ROLES } from "@/lib/device-roles"
import { Loader2, CheckCircle2, Terminal, Activity } from "lucide-react"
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
import { api, Device, DeviceUpdate, Site, CredentialSet } from "@/lib/api"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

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
  const [location, setLocation] = useState("")
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null)
  const [sites, setSites] = useState<Site[]>([])
  const [sitesLoaded, setSitesLoaded] = useState(false)

  // Credential sets state
  const [apiCredentialSets, setApiCredentialSets] = useState<CredentialSet[]>([])
  const [sshCredentialSets, setSshCredentialSets] = useState<CredentialSet[]>([])
  const [selectedApiCredentialId, setSelectedApiCredentialId] = useState<number | null>(null)
  const [selectedSshCredentialId, setSelectedSshCredentialId] = useState<number | null>(null)
  const [credentialsLoaded, setCredentialsLoaded] = useState(false)

  // SNMP monitoring state
  const [enableSnmp, setEnableSnmp] = useState(false)
  const [snmpUseCustom, setSnmpUseCustom] = useState(false)
  const [snmpVersion, setSnmpVersion] = useState("v2c")
  const [snmpCommunity, setSnmpCommunity] = useState("")
  const [snmpPort, setSnmpPort] = useState("161")

  // Load sites when dialog opens
  useEffect(() => {
    if (open && !sitesLoaded) {
      api.getSites()
        .then((result) => {
          setSites(result.sites)
          setSitesLoaded(true)
        })
        .catch(() => {
          setSitesLoaded(true)
        })
    }
  }, [open, sitesLoaded])

  // Load credential sets when dialog opens
  useEffect(() => {
    if (open && !credentialsLoaded) {
      Promise.all([
        api.getCredentialSets("api"),
        api.getCredentialSets("ssh"),
      ])
        .then(([apiCreds, sshCreds]) => {
          setApiCredentialSets(apiCreds.credentials)
          setSshCredentialSets(sshCreds.credentials)
          setCredentialsLoaded(true)
        })
        .catch(() => {
          // Silently fail - credentials are optional (user may not be admin)
          setCredentialsLoaded(true)
        })
    }
  }, [open, credentialsLoaded])

  // "auto" = no manual role; the backend infers from the board name
  const [selectedRole, setSelectedRole] = useState<string>("auto")

  // Load device data only when dialog first opens (not on every device prop update)
  const prevOpen = useRef(false)
  useEffect(() => {
    if (device && open && !prevOpen.current) {
      setHost(device.host || "")
      setApiPort(device.api_port.toString())
      setApiSsl(device.api_ssl)
      setApiUser(device.api_user || "")
      setApiPassword("") // Don't show existing password
      setEnableTerminal(device.terminal_enabled)
      setSshPort(device.ssh_port.toString())
      setSshUser(device.ssh_user || "")
      setSshPassword("") // Don't show existing password
      setName(device.name || "")
      setLocation(device.location || "")
      setSelectedSiteId(device.site_id)
      setSelectedRole(device.role_source === "manual" && device.role ? device.role : "auto")
      // Reset credential set selections (start with manual entry)
      setSelectedApiCredentialId(null)
      setSelectedSshCredentialId(null)
      // SNMP settings
      setEnableSnmp(device.snmp_enabled)
      setSnmpUseCustom(device.snmp_use_custom)
      setSnmpVersion(device.snmp_version || "v2c")
      setSnmpCommunity("") // Don't show existing community
      setSnmpPort(device.snmp_port?.toString() || "161")
      setError(null)
      setTestResult(null)
    }
    prevOpen.current = open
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
      // Validate required fields - only for direct mode devices
      const isAgentMode = device.connection_mode === "agent"
      if (!isAgentMode) {
        if (!host.trim()) {
          throw new Error("Host/IP is required")
        }
        // Only require username if not using saved credential set
        if (!selectedApiCredentialId && !apiUser.trim()) {
          throw new Error("Username is required")
        }
      }

      // Build update data - only include changed fields
      const updateData: DeviceUpdate = {}

      if (host.trim() !== device.host) updateData.host = host.trim()
      if (parseInt(apiPort) !== device.api_port) updateData.api_port = parseInt(apiPort) || 8728
      if (apiSsl !== device.api_ssl) updateData.api_ssl = apiSsl

      // Handle API credentials - either use credential set or manual entry
      if (selectedApiCredentialId) {
        updateData.api_credential_id = selectedApiCredentialId
      } else {
        if (apiUser.trim() !== (device.api_user || "")) updateData.api_user = apiUser.trim()
        if (apiPassword) updateData.api_password = apiPassword
      }

      if (name.trim() !== (device.name || "")) updateData.name = name.trim() || undefined
      if (location.trim() !== (device.location || "")) updateData.location = location.trim() || undefined
      if (selectedSiteId !== device.site_id) updateData.site_id = selectedSiteId

      // Role: "auto" clears any manual role (backend re-infers from board); otherwise set it manually
      const currentManualRole = device.role_source === "manual" && device.role ? device.role : "auto"
      if (selectedRole !== currentManualRole) updateData.role = selectedRole === "auto" ? "" : selectedRole

      // Handle SSH settings
      const newSshPort = parseInt(sshPort) || 22
      if (newSshPort !== device.ssh_port) updateData.ssh_port = newSshPort

      // Handle SSH credentials - either use credential set or manual entry
      if (enableTerminal) {
        if (selectedSshCredentialId) {
          updateData.ssh_credential_id = selectedSshCredentialId
        } else {
          if (sshUser.trim() !== (device.ssh_user || "")) updateData.ssh_user = sshUser.trim() || undefined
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
        }
      } else if (device.terminal_enabled) {
        // Disabling terminal - clear SSH password
        updateData.ssh_password = ""
      }

      // Handle SNMP settings
      if (enableSnmp !== device.snmp_enabled) updateData.snmp_enabled = enableSnmp
      if (enableSnmp) {
        if (snmpUseCustom !== device.snmp_use_custom) updateData.snmp_use_custom = snmpUseCustom
        if (snmpUseCustom) {
          if (snmpVersion !== device.snmp_version) updateData.snmp_version = snmpVersion
          const newSnmpPort = parseInt(snmpPort) || 161
          if (newSnmpPort !== device.snmp_port) updateData.snmp_port = newSnmpPort
          if (snmpCommunity) updateData.snmp_community = snmpCommunity
        }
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
      <DialogContent className="bg-background border-border sm:max-w-[600px] max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-foreground">Edit Device</DialogTitle>
          <DialogDescription className="text-muted-foreground">
            Update device settings. Leave password fields empty to keep existing passwords.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
          <div className="grid gap-4 py-4 overflow-y-auto pr-2">
            {/* Host/IP */}
            <div className="grid gap-2">
              <Label htmlFor="edit-host" className="text-foreground">
                Host / IP Address <span className="text-destructive">*</span>
              </Label>
              <Input
                id="edit-host"
                placeholder="192.168.1.1 or router.example.com"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                disabled={loading}
              />
            </div>

            {/* API Port and SSL */}
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="edit-apiPort" className="text-foreground">
                  API Port
                </Label>
                <Input
                  id="edit-apiPort"
                  type="number"
                  placeholder="8728"
                  value={apiPort}
                  onChange={(e) => setApiPort(e.target.value)}
                  className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                  disabled={loading}
                />
              </div>
              <div className="grid gap-2">
                <Label className="text-foreground">SSL</Label>
                <button
                  type="button"
                  onClick={() => {
                    setApiSsl(!apiSsl)
                    setApiPort(apiSsl ? "8728" : "8729")
                  }}
                  className={`h-10 px-4 rounded-md border transition-colors ${
                    apiSsl
                      ? "bg-primary/10 border-primary text-primary"
                      : "bg-background border-border text-muted-foreground hover:bg-secondary/50"
                  }`}
                  disabled={loading}
                >
                  {apiSsl ? "SSL Enabled" : "SSL Disabled"}
                </button>
              </div>
            </div>

            {/* API Credentials Section */}
            <div className="grid gap-4 p-4 bg-secondary/30 rounded-lg border border-border">
              {/* Saved API Credentials Dropdown */}
              {apiCredentialSets.length > 0 && (
                <div className="grid gap-2">
                  <Label>Use Saved Credentials</Label>
                  <Select
                    value={selectedApiCredentialId?.toString() || "manual"}
                    onValueChange={(v) => {
                      if (v === "manual") {
                        setSelectedApiCredentialId(null)
                      } else {
                        setSelectedApiCredentialId(parseInt(v))
                        const cred = apiCredentialSets.find(c => c.id === parseInt(v))
                        if (cred) setApiUser(cred.username)
                      }
                    }}
                  >
                    <SelectTrigger className="bg-background border-border">
                      <SelectValue placeholder="Select saved credentials or enter manually" />
                    </SelectTrigger>
                    <SelectContent className="bg-popover border-border">
                      <SelectItem value="manual">Enter credentials manually</SelectItem>
                      {apiCredentialSets.map((cred) => (
                        <SelectItem key={cred.id} value={cred.id.toString()}>
                          {cred.name} ({cred.username})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              {/* Show selected API credential info */}
              {selectedApiCredentialId && (
                <div className="p-3 bg-background/50 rounded-lg border border-border">
                  <p className="text-sm text-muted-foreground">
                    Using saved credentials: <span className="font-medium text-foreground">
                      {apiCredentialSets.find(c => c.id === selectedApiCredentialId)?.name}
                    </span>
                  </p>
                </div>
              )}

              {/* Manual API Entry - shown when no credential set selected */}
              {!selectedApiCredentialId && (
                <>
                  {/* Username */}
                  <div className="grid gap-2">
                    <Label htmlFor="edit-apiUser" className="text-foreground">
                      API Username <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="edit-apiUser"
                      placeholder="admin"
                      value={apiUser}
                      onChange={(e) => setApiUser(e.target.value)}
                      className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                      disabled={loading}
                    />
                  </div>

                  {/* Password */}
                  <div className="grid gap-2">
                    <Label htmlFor="edit-apiPassword" className="text-foreground">
                      API Password
                    </Label>
                    <Input
                      id="edit-apiPassword"
                      type="password"
                      placeholder="Leave empty to keep current"
                      value={apiPassword}
                      onChange={(e) => setApiPassword(e.target.value)}
                      className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                      disabled={loading}
                    />
                  </div>
                </>
              )}
            </div>

            {/* Enable Terminal Toggle */}
            <div className="grid gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEnableTerminal(!enableTerminal)}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                  enableTerminal
                    ? "bg-primary/10 border-primary text-foreground"
                    : "bg-background border-border text-muted-foreground hover:border-muted-foreground/30"
                }`}
                disabled={loading}
              >
                <Terminal className="h-5 w-5" />
                <div className="flex-1 text-left">
                  <div className="font-medium">Enable SSH Terminal</div>
                  <div className="text-xs opacity-70">Allow full terminal access via SSH</div>
                </div>
                <div className={`w-10 h-6 rounded-full transition-colors ${enableTerminal ? "bg-primary" : "bg-border"}`}>
                  <div className={`w-5 h-5 rounded-full bg-background mt-0.5 transition-transform ${enableTerminal ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                </div>
              </button>
            </div>

            {/* SSH Settings (shown when terminal enabled) */}
            {enableTerminal && (
              <div className="grid gap-4 p-4 bg-secondary/30 rounded-lg border border-border">
                {/* Saved SSH Credentials Dropdown */}
                {sshCredentialSets.length > 0 && (
                  <div className="grid gap-2">
                    <Label>Use Saved SSH Credentials</Label>
                    <Select
                      value={selectedSshCredentialId?.toString() || "manual"}
                      onValueChange={(v) => {
                        if (v === "manual") {
                          setSelectedSshCredentialId(null)
                          setSshUser("")
                        } else {
                          setSelectedSshCredentialId(parseInt(v))
                          const cred = sshCredentialSets.find(c => c.id === parseInt(v))
                          if (cred) setSshUser(cred.username)
                        }
                      }}
                    >
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue placeholder="Select saved credentials or enter manually" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        <SelectItem value="manual">Enter credentials manually</SelectItem>
                        {sshCredentialSets.map((cred) => (
                          <SelectItem key={cred.id} value={cred.id.toString()}>
                            {cred.name} ({cred.username})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Show selected SSH credential info */}
                {selectedSshCredentialId && (
                  <div className="p-3 bg-background/50 rounded-lg border border-border">
                    <p className="text-sm text-muted-foreground">
                      Using saved SSH credentials: <span className="font-medium text-foreground">
                        {sshCredentialSets.find(c => c.id === selectedSshCredentialId)?.name}
                      </span>
                    </p>
                  </div>
                )}

                {/* Manual SSH Entry - shown when no credential set selected */}
                {!selectedSshCredentialId && (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="edit-sshUser" className="text-foreground">
                        SSH Username
                      </Label>
                      <Input
                        id="edit-sshUser"
                        placeholder="Leave empty to use API username"
                        value={sshUser}
                        onChange={(e) => setSshUser(e.target.value)}
                        className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                        disabled={loading}
                      />
                    </div>

                    <div className="grid gap-2">
                      <Label htmlFor="edit-sshPassword" className="text-foreground">
                        SSH Password
                      </Label>
                      <Input
                        id="edit-sshPassword"
                        type="password"
                        placeholder={device.terminal_enabled ? "Leave empty to keep current" : "Leave empty to use API password"}
                        value={sshPassword}
                        onChange={(e) => setSshPassword(e.target.value)}
                        className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                        disabled={loading}
                      />
                    </div>
                  </>
                )}

                <div className="grid gap-2">
                  <Label htmlFor="edit-sshPort" className="text-foreground">
                    SSH Port
                  </Label>
                  <Input
                    id="edit-sshPort"
                    type="number"
                    placeholder="22"
                    value={sshPort}
                    onChange={(e) => setSshPort(e.target.value)}
                    className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                    disabled={loading}
                  />
                </div>
              </div>
            )}

            {/* Enable SNMP Monitoring Toggle - Only for direct mode devices */}
            {device?.connection_mode !== "agent" && (
              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => setEnableSnmp(!enableSnmp)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                    enableSnmp
                      ? "bg-primary/10 border-primary text-foreground"
                      : "bg-background border-border text-muted-foreground hover:border-muted-foreground/30"
                  }`}
                  disabled={loading}
                >
                  <Activity className="h-5 w-5" />
                  <div className="flex-1 text-left">
                    <div className="font-medium">Enable SNMP Monitoring</div>
                    <div className="text-xs opacity-70">Background health checks via SNMP</div>
                  </div>
                  <div className={`w-10 h-6 rounded-full transition-colors ${enableSnmp ? "bg-primary" : "bg-border"}`}>
                    <div className={`w-5 h-5 rounded-full bg-background mt-0.5 transition-transform ${enableSnmp ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                  </div>
                </button>
              </div>
            )}

            {/* SNMP Settings (shown when SNMP enabled - only for direct mode devices) */}
            {enableSnmp && device?.connection_mode !== "agent" && (
              <div className="grid gap-4 p-4 bg-secondary/30 rounded-lg border border-border">
                {/* Use Custom Settings Checkbox */}
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="edit-snmpUseCustom"
                    checked={snmpUseCustom}
                    onChange={(e) => setSnmpUseCustom(e.target.checked)}
                    className="h-4 w-4"
                    disabled={loading}
                  />
                  <Label htmlFor="edit-snmpUseCustom" className="text-sm font-normal cursor-pointer">
                    Use custom SNMP settings
                  </Label>
                </div>

                {snmpUseCustom ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="grid gap-2">
                        <Label htmlFor="edit-snmpVersion">SNMP Version</Label>
                        <Select value={snmpVersion} onValueChange={setSnmpVersion} disabled={loading}>
                          <SelectTrigger className="bg-background border-border">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="v1">SNMPv1</SelectItem>
                            <SelectItem value="v2c">SNMPv2c</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="edit-snmpPort">SNMP Port</Label>
                        <Input
                          id="edit-snmpPort"
                          type="number"
                          placeholder="161"
                          value={snmpPort}
                          onChange={(e) => setSnmpPort(e.target.value)}
                          className="bg-background border-border"
                          disabled={loading}
                        />
                      </div>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="edit-snmpCommunity">Community String</Label>
                      <Input
                        id="edit-snmpCommunity"
                        type="password"
                        placeholder={device?.snmp_community_set ? "Leave empty to keep current" : "e.g., public"}
                        value={snmpCommunity}
                        onChange={(e) => setSnmpCommunity(e.target.value)}
                        className="bg-background border-border"
                        disabled={loading}
                      />
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Using global SNMP defaults from Settings
                  </p>
                )}
              </div>
            )}

            {/* Device Name (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="edit-name" className="text-foreground">
                Device Name
              </Label>
              <Input
                id="edit-name"
                placeholder="e.g., Core Router 1"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                disabled={loading}
              />
            </div>

            {/* Location (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="edit-location" className="text-foreground">
                Location
              </Label>
              <Input
                id="edit-location"
                placeholder="e.g., Server Room A, Rack 12"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="bg-background border-border text-foreground placeholder:text-muted-foreground"
                disabled={loading}
              />
            </div>

            {/* Site (optional) */}
            <div className="grid gap-2">
              <Label htmlFor="edit-site" className="text-foreground">
                Site
              </Label>
              <Select
                value={selectedSiteId?.toString() || "none"}
                onValueChange={(v) => setSelectedSiteId(v === "none" ? null : parseInt(v))}
                disabled={loading}
              >
                <SelectTrigger className="bg-background border-border text-foreground">
                  <SelectValue placeholder="Select a site" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="none">No site</SelectItem>
                  {sites.map((site) => (
                    <SelectItem key={site.id} value={site.id.toString()}>
                      {site.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Role */}
            <div className="grid gap-2">
              <Label htmlFor="edit-role" className="text-foreground">
                Role
              </Label>
              <Select value={selectedRole} onValueChange={setSelectedRole} disabled={loading}>
                <SelectTrigger id="edit-role" className="bg-background border-border text-foreground">
                  <SelectValue placeholder="Auto-detect from model" />
                </SelectTrigger>
                <SelectContent className="bg-popover border-border">
                  <SelectItem value="auto">
                    Auto-detect from model{device && device.role_source !== "manual" && device.role ? ` (currently ${device.role})` : ""}
                  </SelectItem>
                  {DEVICE_ROLES.map((r) => (
                    <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Access points and CPEs open in the simplified view by default
              </p>
            </div>

            {/* Error message */}
            {error && (
              <div className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg">
                {error}
              </div>
            )}

            {/* Test result */}
            {testResult && (
              <div
                className={`text-sm p-3 rounded-lg ${
                  testResult.success
                    ? "text-foreground bg-secondary"
                    : "text-muted-foreground bg-secondary"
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
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={loading || testing || testResult?.success}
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
