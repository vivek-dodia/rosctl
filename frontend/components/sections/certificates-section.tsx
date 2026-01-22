"use client"

import { useEffect, useState, useCallback } from "react"
import { Loader2, RefreshCw, Shield, ShieldCheck, ShieldX, Key, Calendar, AlertTriangle, Plus, Trash2, Pencil, MoreVertical, Check, X as XIcon } from "lucide-react"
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api } from "@/lib/api"
import { useAutoRefresh } from "@/hooks/use-auto-refresh"
import { toast } from "@/hooks/use-toast"

// Parse days_valid or estimate from expires_after
const getDaysUntilExpiry = (cert: CertificateData): number => {
  // If days_valid is provided, use it
  if (cert.days_valid) {
    const days = parseInt(cert.days_valid, 10)
    if (!isNaN(days)) return days
  }

  // Try to parse invalid_after date (format: "jan/15/2025 12:00:00")
  if (cert.invalid_after) {
    try {
      // RouterOS date format: "jan/15/2025 12:00:00" or "2025-01-15"
      const dateStr = cert.invalid_after
      let expiryDate: Date | null = null

      // Try ISO format first
      if (dateStr.includes("-")) {
        expiryDate = new Date(dateStr)
      } else {
        // Parse RouterOS format (mon/dd/yyyy hh:mm:ss)
        const months: { [key: string]: number } = {
          jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
          jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
        }
        const parts = dateStr.split(" ")[0].split("/")
        if (parts.length === 3) {
          const month = months[parts[0].toLowerCase()]
          const day = parseInt(parts[1], 10)
          const year = parseInt(parts[2], 10)
          if (month !== undefined && !isNaN(day) && !isNaN(year)) {
            expiryDate = new Date(year, month, day)
          }
        }
      }

      if (expiryDate && !isNaN(expiryDate.getTime())) {
        const now = new Date()
        const diffTime = expiryDate.getTime() - now.getTime()
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        return diffDays
      }
    } catch {
      // Fall through to default
    }
  }

  return Infinity
}

interface CertificateData {
  _index?: string
  name?: string
  common_name?: string
  fingerprint?: string
  invalid_before?: string
  invalid_after?: string
  expires_after?: string
  days_valid?: string
  trusted?: string
  key_type?: string
  key_size?: string
  subject_alt_name?: string
  ca?: string
  private_key?: string
  issued?: string
  revoked?: string
  expired?: string
}

interface CertificatesSectionProps {
  deviceId: number
  refreshKey?: number
}

export function CertificatesSection({ deviceId }: CertificatesSectionProps) {
  const [certs, setCerts] = useState<CertificateData[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Create dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [creating, setCreating] = useState(false)
  const [formName, setFormName] = useState("")
  const [formCommonName, setFormCommonName] = useState("")
  const [formDaysValid, setFormDaysValid] = useState("365")
  const [formKeyType, setFormKeyType] = useState("rsa")
  const [formKeySize, setFormKeySize] = useState("2048")
  const [formTrusted, setFormTrusted] = useState(true)

  // Edit dialog state
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [editingCert, setEditingCert] = useState<CertificateData | null>(null)
  const [editName, setEditName] = useState("")
  const [editTrusted, setEditTrusted] = useState(false)
  const [saving, setSaving] = useState(false)

  // Delete dialog state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [deletingCert, setDeletingCert] = useState<CertificateData | null>(null)
  const [confirmText, setConfirmText] = useState("")
  const [deleting, setDeleting] = useState(false)

  const fetchCerts = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.executeCommand(deviceId, "/certificate/print")
      if (result.success && result.data) {
        setCerts(result.data as CertificateData[])
      } else {
        setError(result.error || "Failed to fetch certificates")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch certificates")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const { isRefreshing } = useAutoRefresh({
    interval: 60000,
    onRefresh: () => fetchCerts(false),
  })

  useEffect(() => {
    fetchCerts(true)
  }, [fetchCerts])

  // Create self-signed certificate
  const handleCreate = async () => {
    if (!formName.trim() || !formCommonName.trim()) {
      toast({ title: "Error", description: "Name and Common Name are required", variant: "destructive" })
      return
    }

    setCreating(true)
    try {
      // Create self-signed certificate using terminal command
      const cmd = `/certificate/add name=${formName} common-name=${formCommonName} days-valid=${formDaysValid} key-type=${formKeyType} key-size=${formKeySize} trusted=${formTrusted ? "yes" : "no"}`
      await api.terminalExecute(deviceId, cmd)

      // Sign it to make it self-signed
      await api.terminalExecute(deviceId, `/certificate/sign ${formName}`)

      toast({ title: "Success", description: `Certificate "${formName}" created` })
      setCreateDialogOpen(false)
      resetCreateForm()
      fetchCerts(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to create certificate",
        variant: "destructive",
      })
    } finally {
      setCreating(false)
    }
  }

  const resetCreateForm = () => {
    setFormName("")
    setFormCommonName("")
    setFormDaysValid("365")
    setFormKeyType("rsa")
    setFormKeySize("2048")
    setFormTrusted(true)
  }

  // Edit certificate
  const openEditDialog = (cert: CertificateData) => {
    setEditingCert(cert)
    setEditName(cert.name || "")
    setEditTrusted(cert.trusted === "true")
    setEditDialogOpen(true)
  }

  const handleEdit = async () => {
    if (!editingCert?.name || !editName.trim()) return

    setSaving(true)
    try {
      const data: Record<string, string> = {}
      if (editName !== editingCert.name) {
        data.name = editName
      }
      if ((editTrusted ? "true" : "false") !== editingCert.trusted) {
        data.trusted = editTrusted ? "yes" : "no"
      }

      if (Object.keys(data).length > 0) {
        await api.resourceAction(deviceId, {
          resource: "/certificate",
          action: "set",
          id: editingCert.name,
          data,
        })
        toast({ title: "Success", description: "Certificate updated" })
      }

      setEditDialogOpen(false)
      fetchCerts(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update certificate",
        variant: "destructive",
      })
    } finally {
      setSaving(false)
    }
  }

  // Delete certificate
  const openDeleteDialog = (cert: CertificateData) => {
    setDeletingCert(cert)
    setConfirmText("")
    setDeleteDialogOpen(true)
  }

  const handleDelete = async () => {
    if (!deletingCert?.name || confirmText.toLowerCase() !== "delete") return

    setDeleting(true)
    try {
      await api.resourceAction(deviceId, {
        resource: "/certificate",
        action: "remove",
        id: deletingCert.name,
      })
      toast({ title: "Success", description: `Certificate "${deletingCert.name}" deleted` })
      setDeleteDialogOpen(false)
      fetchCerts(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to delete certificate",
        variant: "destructive",
      })
    } finally {
      setDeleting(false)
      setConfirmText("")
    }
  }

  // Toggle trusted status quickly
  const handleToggleTrusted = async (cert: CertificateData) => {
    if (!cert.name) return

    try {
      const newTrusted = cert.trusted !== "true"
      await api.resourceAction(deviceId, {
        resource: "/certificate",
        action: "set",
        id: cert.name,
        data: { trusted: newTrusted ? "yes" : "no" },
      })
      toast({
        title: "Success",
        description: `Certificate "${cert.name}" ${newTrusted ? "trusted" : "untrusted"}`,
      })
      fetchCerts(false)
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Failed to update certificate",
        variant: "destructive",
      })
    }
  }

  const isExpired = (cert: CertificateData) => cert.expired === "true"
  const isTrusted = (cert: CertificateData) => cert.trusted === "true"
  const isCA = (cert: CertificateData) => cert.ca === "true" || cert.ca === "yes"
  const hasPrivateKey = (cert: CertificateData) => cert.private_key === "true" || cert.private_key === "yes"
  const isExpiringSoon = (cert: CertificateData, days: number = 30) => {
    if (isExpired(cert)) return false
    const daysUntilExpiry = getDaysUntilExpiry(cert)
    return daysUntilExpiry <= days && daysUntilExpiry > 0
  }

  // Calculate warnings
  const expiredCerts = certs.filter(c => isExpired(c))
  const expiringCerts = certs.filter(c => isExpiringSoon(c, 30))
  const criticalCerts = certs.filter(c => isExpiringSoon(c, 7))
  const hasWarnings = expiredCerts.length > 0 || expiringCerts.length > 0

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
        <Button variant="outline" size="sm" onClick={() => fetchCerts(true)}>
          <RefreshCw className="h-4 w-4 mr-2" />
          Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Certificates ({certs.length})</h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => fetchCerts(false)} disabled={isRefreshing}>
            <RefreshCw className={`h-4 w-4 mr-2 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </Button>
          <Button
            size="sm"
            onClick={() => setCreateDialogOpen(true)}
            className="bg-foreground text-background hover:bg-foreground/90"
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Certificate
          </Button>
        </div>
      </div>

      {/* Certificate Expiry Warnings */}
      {hasWarnings && (
        <div className="bg-card rounded-lg p-4 border border-border">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-muted-foreground mt-0.5 shrink-0" />
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-foreground mb-1">
                Certificate Attention Required
              </h4>
              <p className="text-sm text-muted-foreground mb-2">
                Some certificates need attention. Review and renew as needed.
              </p>
              <div className="flex flex-wrap gap-2">
                {expiredCerts.length > 0 && (
                  <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-medium">
                    {expiredCerts.length} expired certificate{expiredCerts.length !== 1 ? "s" : ""}
                  </span>
                )}
                {criticalCerts.length > 0 && (
                  <span className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs font-medium">
                    {criticalCerts.length} expiring within 7 days
                  </span>
                )}
                {expiringCerts.filter(c => !criticalCerts.includes(c)).length > 0 && (
                  <span className="px-2 py-1 bg-secondary text-muted-foreground rounded text-xs font-medium">
                    {expiringCerts.filter(c => !criticalCerts.includes(c)).length} expiring within 30 days
                  </span>
                )}
              </div>
              {(expiredCerts.length > 0 || expiringCerts.length > 0) && (
                <div className="mt-2 text-xs text-muted-foreground">
                  Affected: {[...expiredCerts, ...expiringCerts].slice(0, 3).map(c => c.name || c.common_name).join(", ")}
                  {[...expiredCerts, ...expiringCerts].length > 3 && ` +${[...expiredCerts, ...expiringCerts].length - 3} more`}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {certs.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <Shield className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No certificates found</p>
        </div>
      ) : (
        <div className="bg-card rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-4 text-left font-medium w-12">#</th>
                  <th className="p-4 text-left font-medium">Name</th>
                  <th className="p-4 text-left font-medium">Common Name</th>
                  <th className="p-4 text-left font-medium">Key</th>
                  <th className="p-4 text-left font-medium">Expires</th>
                  <th className="p-4 text-left font-medium">Status</th>
                  <th className="p-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {certs.map((cert, idx) => (
                  <tr
                    key={`${cert.name}-${idx}`}
                    className={`border-b border-border last:border-0 hover:bg-secondary transition-colors ${
                      isExpired(cert) ? "opacity-50" : ""
                    } ${
                      isExpiringSoon(cert, 7) ? "bg-red-500/5" : isExpiringSoon(cert, 30) ? "bg-secondary/50" : ""
                    }`}
                  >
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{cert._index || idx}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        {isExpired(cert) ? (
                          <ShieldX className="h-4 w-4 text-red-500" />
                        ) : isTrusted(cert) ? (
                          <ShieldCheck className="h-4 w-4 text-green-500" />
                        ) : (
                          <Shield className="h-4 w-4 text-foreground" />
                        )}
                        <span className="text-sm font-medium text-foreground">{cert.name || "-"}</span>
                      </div>
                    </td>
                    <td className="p-4">
                      <span className="text-sm text-muted-foreground">{cert.common_name || "-"}</span>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-2">
                        {hasPrivateKey(cert) && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            <Key className="h-3 w-3" />
                            Private
                          </span>
                        )}
                        {cert.key_type && (
                          <span className="text-xs text-muted-foreground">
                            {cert.key_type} {cert.key_size}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        {cert.invalid_after || cert.expires_after || "-"}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex gap-1 flex-wrap">
                        {isExpired(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-400">
                            Expired
                          </span>
                        )}
                        {isExpiringSoon(cert, 7) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-red-500/20 text-red-400">
                            Expiring Soon
                          </span>
                        )}
                        {!isExpiringSoon(cert, 7) && isExpiringSoon(cert, 30) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            Expiring
                          </span>
                        )}
                        {isTrusted(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            Trusted
                          </span>
                        )}
                        {isCA(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-foreground">
                            CA
                          </span>
                        )}
                        {!isExpired(cert) && !isExpiringSoon(cert, 30) && !isTrusted(cert) && !isCA(cert) && (
                          <span className="inline-flex px-2 py-0.5 rounded text-xs font-medium bg-secondary text-muted-foreground">
                            Valid
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="p-4">
                      <div className="flex items-center justify-end">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => handleToggleTrusted(cert)}>
                              {isTrusted(cert) ? (
                                <>
                                  <XIcon className="h-4 w-4 mr-2" />
                                  Remove Trust
                                </>
                              ) : (
                                <>
                                  <Check className="h-4 w-4 mr-2" />
                                  Set Trusted
                                </>
                              )}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => openEditDialog(cert)}>
                              <Pencil className="h-4 w-4 mr-2" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => openDeleteDialog(cert)}
                              className="text-destructive focus:text-destructive"
                            >
                              <Trash2 className="h-4 w-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Certificate Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={(open) => {
        if (!creating) {
          setCreateDialogOpen(open)
          if (!open) resetCreateForm()
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-muted-foreground" />
              Create Self-Signed Certificate
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Generate a new self-signed certificate for this device.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="cert-name" className="text-sm text-muted-foreground">
                  Name *
                </Label>
                <Input
                  id="cert-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="my-cert"
                  className="bg-secondary border-0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="common-name" className="text-sm text-muted-foreground">
                  Common Name *
                </Label>
                <Input
                  id="common-name"
                  value={formCommonName}
                  onChange={(e) => setFormCommonName(e.target.value)}
                  placeholder="example.com"
                  className="bg-secondary border-0"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="days-valid" className="text-sm text-muted-foreground">
                  Days Valid
                </Label>
                <Input
                  id="days-valid"
                  type="number"
                  value={formDaysValid}
                  onChange={(e) => setFormDaysValid(e.target.value)}
                  className="bg-secondary border-0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="key-type" className="text-sm text-muted-foreground">
                  Key Type
                </Label>
                <Select value={formKeyType} onValueChange={setFormKeyType}>
                  <SelectTrigger className="bg-secondary border-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="rsa">RSA</SelectItem>
                    <SelectItem value="ec">EC</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="key-size" className="text-sm text-muted-foreground">
                  Key Size
                </Label>
                <Select value={formKeySize} onValueChange={setFormKeySize}>
                  <SelectTrigger className="bg-secondary border-0">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {formKeyType === "rsa" ? (
                      <>
                        <SelectItem value="1024">1024</SelectItem>
                        <SelectItem value="2048">2048</SelectItem>
                        <SelectItem value="4096">4096</SelectItem>
                      </>
                    ) : (
                      <>
                        <SelectItem value="256">secp256r1</SelectItem>
                        <SelectItem value="384">secp384r1</SelectItem>
                        <SelectItem value="521">secp521r1</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="trusted"
                checked={formTrusted}
                onChange={(e) => setFormTrusted(e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              <Label htmlFor="trusted" className="text-sm text-muted-foreground cursor-pointer">
                Set as trusted
              </Label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)} disabled={creating}>
              Cancel
            </Button>
            <Button
              onClick={handleCreate}
              disabled={creating || !formName.trim() || !formCommonName.trim()}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Creating...
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-2" />
                  Create
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Certificate Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={(open) => {
        if (!saving) {
          setEditDialogOpen(open)
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-5 w-5 text-muted-foreground" />
              Edit Certificate
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name" className="text-sm text-muted-foreground">
                Name
              </Label>
              <Input
                id="edit-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="bg-secondary border-0"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="edit-trusted"
                checked={editTrusted}
                onChange={(e) => setEditTrusted(e.target.checked)}
                className="h-4 w-4 rounded border-border"
              />
              <Label htmlFor="edit-trusted" className="text-sm text-muted-foreground cursor-pointer">
                Trusted
              </Label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditDialogOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button
              onClick={handleEdit}
              disabled={saving || !editName.trim()}
              className="bg-foreground text-background hover:bg-foreground/90"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Certificate Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={(open) => {
        if (!deleting) {
          setDeleteDialogOpen(open)
          if (!open) setConfirmText("")
        }
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" />
              Delete Certificate
            </DialogTitle>
            <DialogDescription className="text-muted-foreground">
              This will permanently delete the certificate &quot;{deletingCert?.name}&quot;. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20">
              <p className="text-sm text-foreground">
                To confirm, type <code className="px-1.5 py-0.5 bg-background rounded font-mono font-bold">delete</code> below:
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="delete-confirm" className="text-sm text-muted-foreground">
                Confirmation
              </Label>
              <Input
                id="delete-confirm"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder='Type "delete" to confirm'
                className="bg-secondary border-0 font-mono"
                autoComplete="off"
                autoFocus
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)} disabled={deleting}>
              Cancel
            </Button>
            <Button
              onClick={handleDelete}
              disabled={confirmText.toLowerCase() !== "delete" || deleting}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              {deleting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete
                </>
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
