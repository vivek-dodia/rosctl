"use client"

import { useEffect, useState, useCallback } from "react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { api, EnrollmentKey, PendingDevice } from "@/lib/api"
import {
  Loader2,
  Plus,
  Trash2,
  Check,
  X,
  Copy,
  RefreshCw,
  Key,
  Clock,
  Server,
  ExternalLink,
  Box,
  Radio,
  Network
} from "lucide-react"
import { formatDistanceToNow } from "date-fns"

export default function EnrollmentPage() {
  const [enrollmentKeys, setEnrollmentKeys] = useState<EnrollmentKey[]>([])
  const [pendingDevices, setPendingDevices] = useState<PendingDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Create key form
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [newKeyDescription, setNewKeyDescription] = useState("")
  const [newKeyMaxUses, setNewKeyMaxUses] = useState<string>("")
  const [creating, setCreating] = useState(false)

  // Adopt dialog
  const [adoptingSerial, setAdoptingSerial] = useState<string | null>(null)
  const [adoptName, setAdoptName] = useState("")
  const [adopting, setAdopting] = useState(false)

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [keys, pending] = await Promise.all([
        api.getEnrollmentKeys(),
        api.getPendingDevices(),
      ])
      setEnrollmentKeys(keys)
      setPendingDevices(pending)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch data")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
    // Poll pending devices every 15 seconds, pause when tab is hidden
    let interval: NodeJS.Timeout | null = null

    const startPolling = () => {
      if (!interval) {
        interval = setInterval(() => {
          api.getPendingDevices().then(setPendingDevices).catch(console.error)
        }, 15000)
      }
    }

    const stopPolling = () => {
      if (interval) {
        clearInterval(interval)
        interval = null
      }
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        api.getPendingDevices().then(setPendingDevices).catch(console.error)
        startPolling()
      }
    }

    startPolling()
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      stopPolling()
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [fetchData])

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    try {
      const newKey = await api.createEnrollmentKey({
        description: newKeyDescription || undefined,
        max_uses: newKeyMaxUses ? parseInt(newKeyMaxUses) : undefined,
      })
      setEnrollmentKeys(prev => [newKey, ...prev])
      setShowCreateForm(false)
      setNewKeyDescription("")
      setNewKeyMaxUses("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create key")
    } finally {
      setCreating(false)
    }
  }

  const handleDeleteKey = async (keyId: number) => {
    if (!confirm("Are you sure you want to delete this enrollment key?")) return
    try {
      await api.deleteEnrollmentKey(keyId)
      setEnrollmentKeys(prev => prev.filter(k => k.id !== keyId))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete key")
    }
  }

  const handleCopyKey = async (key: string) => {
    await navigator.clipboard.writeText(key)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  const handleAdopt = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!adoptingSerial) return
    setAdopting(true)
    try {
      await api.adoptDevice(adoptingSerial, { name: adoptName || undefined })
      setPendingDevices(prev => prev.filter(d => d.serial !== adoptingSerial))
      setAdoptingSerial(null)
      setAdoptName("")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to adopt device")
    } finally {
      setAdopting(false)
    }
  }

  const handleReject = async (serial: string) => {
    if (!confirm(`Are you sure you want to reject device ${serial}?`)) return
    try {
      await api.rejectDevice(serial)
      setPendingDevices(prev => prev.filter(d => d.serial !== serial))
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reject device")
    }
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            {/* Page Header */}
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Enrollment</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  Manage enrollment keys and adopt pending devices
                </p>
              </div>
              <button
                onClick={fetchData}
                className="p-2 rounded-md hover:bg-accent text-muted-foreground hover:text-foreground transition-colors"
                title="Refresh"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </button>
            </div>

            {error && (
              <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 text-destructive text-sm">
                {error}
                <button onClick={() => setError(null)} className="ml-2 underline">
                  Dismiss
                </button>
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-foreground" />
              </div>
            ) : (
              <>
                {/* Enrollment Keys Section */}
                <section className="bg-card rounded-lg border border-border">
                  <div className="p-4 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Key className="h-4 w-4 text-muted-foreground" />
                      <h2 className="font-medium">Enrollment Keys</h2>
                      <span className="text-sm text-muted-foreground">
                        ({enrollmentKeys.length})
                      </span>
                    </div>
                    <button
                      onClick={() => setShowCreateForm(!showCreateForm)}
                      className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                    >
                      <Plus className="h-4 w-4" />
                      New Key
                    </button>
                  </div>

                  {showCreateForm && (
                    <form onSubmit={handleCreateKey} className="p-4 border-b border-border bg-muted/30">
                      <div className="flex gap-4 items-end">
                        <div className="flex-1">
                          <label className="block text-sm font-medium text-muted-foreground mb-1">
                            Description (optional)
                          </label>
                          <input
                            type="text"
                            value={newKeyDescription}
                            onChange={(e) => setNewKeyDescription(e.target.value)}
                            placeholder="e.g., Production routers"
                            className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                        <div className="w-32">
                          <label className="block text-sm font-medium text-muted-foreground mb-1">
                            Max Uses
                          </label>
                          <input
                            type="number"
                            value={newKeyMaxUses}
                            onChange={(e) => setNewKeyMaxUses(e.target.value)}
                            placeholder="Unlimited"
                            min="1"
                            className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="submit"
                            disabled={creating}
                            className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-md hover:bg-primary/90 disabled:opacity-50 transition-colors"
                          >
                            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowCreateForm(false)}
                            className="px-4 py-2 text-sm font-medium border border-border rounded-md hover:bg-accent transition-colors"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  <div className="divide-y divide-border">
                    {enrollmentKeys.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground">
                        No enrollment keys. Create one to start enrolling devices.
                      </div>
                    ) : (
                      enrollmentKeys.map((key) => (
                        <div key={key.id} className="p-4 flex items-center gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <code className="text-sm font-mono bg-muted px-2 py-0.5 rounded">
                                {key.key}
                              </code>
                              <button
                                onClick={() => handleCopyKey(key.key)}
                                className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                                title="Copy key"
                              >
                                {copiedKey === key.key ? (
                                  <Check className="h-3.5 w-3.5 text-foreground" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              {key.description && <span>{key.description}</span>}
                              <span>
                                Uses: {key.uses}{key.max_uses ? ` / ${key.max_uses}` : " (unlimited)"}
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatDistanceToNow(new Date(key.created_at), { addSuffix: true })}
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => handleDeleteKey(key.id)}
                            className="p-2 text-muted-foreground hover:text-destructive transition-colors"
                            title="Delete key"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                {/* Pending Devices Section */}
                <section className="bg-card rounded-lg border border-border">
                  <div className="p-4 border-b border-border flex items-center gap-2">
                    <Server className="h-4 w-4 text-muted-foreground" />
                    <h2 className="font-medium">Pending Devices</h2>
                    <span className="text-sm text-muted-foreground">
                      ({pendingDevices.length})
                    </span>
                    {pendingDevices.length > 0 && (
                      <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-muted text-muted-foreground rounded-full">
                        Waiting for adoption
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-border">
                    {pendingDevices.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground">
                        No pending devices. Devices will appear here when they register with an enrollment key.
                      </div>
                    ) : (
                      pendingDevices.map((device) => (
                        <div key={device.id} className="p-4 flex items-center gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="font-medium">
                                {device.identity || device.serial}
                              </span>
                              {device.identity && device.source === "agent" && (
                                <span className="text-xs text-muted-foreground font-mono">
                                  ({device.serial})
                                </span>
                              )}
                              {/* Source badge */}
                              {device.source === "netbox" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-purple-500/20 text-purple-400 border border-purple-500/30">
                                  <Box className="h-3 w-3" />
                                  NetBox
                                </span>
                              ) : device.source === "kea" ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                  <Network className="h-3 w-3" />
                                  Kea DHCP
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-blue-500/20 text-blue-400 border border-blue-500/30">
                                  <Radio className="h-3 w-3" />
                                  Agent
                                </span>
                              )}
                              {/* External link to NetBox */}
                              {device.source === "netbox" && device.netbox_url && (
                                <a
                                  href={device.netbox_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                                  title="Open in NetBox"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                              )}
                            </div>
                            <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                              {/* IP address for imported (NetBox / Kea) devices */}
                              {device.source !== "agent" && device.ip_address && (
                                <span className="font-mono">{device.ip_address}</span>
                              )}
                              {/* Lease MAC and classified role for Kea devices */}
                              {device.source === "kea" && device.mac_address && (
                                <span className="font-mono">{device.mac_address}</span>
                              )}
                              {device.source === "kea" && device.device_role && (
                                <span className="px-1.5 py-0.5 rounded bg-muted text-foreground">{device.device_role}</span>
                              )}
                              {device.board && <span>{device.board}</span>}
                              {/* Platform (NetBox) / vendor (Kea) */}
                              {device.source !== "agent" && device.platform && (
                                <span>{device.platform}</span>
                              )}
                              {device.version && <span>v{device.version}</span>}
                              {device.architecture && <span>{device.architecture}</span>}
                              {/* Site and Location for NetBox devices */}
                              {device.source === "netbox" && device.netbox_site_name && (
                                <span>{device.netbox_site_name}</span>
                              )}
                              {device.source === "netbox" && device.netbox_location && (
                                <span className="text-muted-foreground/70">{device.netbox_location}</span>
                              )}
                              <span className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                First seen {formatDistanceToNow(new Date(device.first_seen), { addSuffix: true })}
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => {
                                setAdoptingSerial(device.serial)
                                setAdoptName(device.identity || "")
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-foreground text-background rounded-md hover:bg-foreground/90 transition-colors"
                            >
                              <Check className="h-4 w-4" />
                              Adopt
                            </button>
                            <button
                              onClick={() => handleReject(device.serial)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium border border-border text-muted-foreground rounded-md hover:bg-destructive/10 hover:text-destructive hover:border-destructive/50 transition-colors"
                            >
                              <X className="h-4 w-4" />
                              Reject
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </>
            )}
          </div>
        </main>
      </div>

      {/* Adopt Dialog */}
      {adoptingSerial && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-card border border-border rounded-lg shadow-lg w-full max-w-md p-6">
            <h3 className="text-lg font-semibold mb-4">Adopt Device</h3>
            <form onSubmit={handleAdopt}>
              <div className="mb-4">
                <p className="text-sm text-muted-foreground mb-4">
                  Adopting device with serial: <code className="font-mono">{adoptingSerial}</code>
                </p>
                <label className="block text-sm font-medium text-muted-foreground mb-1">
                  Device Name (optional)
                </label>
                <input
                  type="text"
                  value={adoptName}
                  onChange={(e) => setAdoptName(e.target.value)}
                  placeholder="Enter a name for this device"
                  className="w-full px-3 py-2 text-sm bg-background border border-border rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
                  autoFocus
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdoptingSerial(null)
                    setAdoptName("")
                  }}
                  className="px-4 py-2 text-sm font-medium border border-border rounded-md hover:bg-accent transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adopting}
                  className="px-4 py-2 text-sm font-medium bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50 transition-colors"
                >
                  {adopting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Adopt Device"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
