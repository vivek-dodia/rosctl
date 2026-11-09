"use client"

import { useEffect, useState, useCallback } from "react"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { api, EnrollmentKey, PendingDevice, BulkActionResponse } from "@/lib/api"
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
  Network,
  Search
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

  // Pending list: server-side search, source filter and paging (NetBox + Kea imports can be hundreds of rows)
  const PAGE_SIZE = 50
  const [pendingTotal, setPendingTotal] = useState(0)
  const [pendingPage, setPendingPage] = useState(0)
  const [pendingSource, setPendingSource] = useState<"all" | "netbox" | "kea" | "agent">("all")
  const [pendingSearch, setPendingSearch] = useState("")
  const [debouncedPendingSearch, setDebouncedPendingSearch] = useState("")
  const [pendingLoading, setPendingLoading] = useState(false)
  useEffect(() => {
    const handle = setTimeout(() => {
      // Reset to page 0 together with the search term so a filter change issues one request, not two
      setDebouncedPendingSearch(pendingSearch.trim())
      setPendingPage(0)
    }, 300)
    return () => clearTimeout(handle)
  }, [pendingSearch])
  const changePendingSource = (s: "all" | "netbox" | "kea" | "agent") => {
    setPendingSource(s)
    setPendingPage(0)
  }

  const fetchPending = useCallback(async () => {
    setPendingLoading(true)
    try {
      const result = await api.getPendingDevices({
        skip: pendingPage * PAGE_SIZE,
        limit: PAGE_SIZE,
        source: pendingSource,
        search: debouncedPendingSearch || undefined,
      })
      setPendingDevices(result.devices)
      setPendingTotal(result.total)
      // Rows can disappear between polls (adopted elsewhere, lease gone); keep the selection honest
      const present = new Set(result.devices.map((d) => d.serial))
      setSelectedSerials((prev) => new Set([...prev].filter((s) => present.has(s))))
    } finally {
      setPendingLoading(false)
    }
  }, [pendingPage, pendingSource, debouncedPendingSearch])

  // Keys load once with the page spinner; the pending list refetches on its own as filters/paging change
  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      setEnrollmentKeys(await api.getEnrollmentKeys())
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch data")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  useEffect(() => {
    fetchPending().catch((err) => setError(err instanceof Error ? err.message : "Failed to fetch pending devices"))
  }, [fetchPending])

  useEffect(() => {
    // Poll pending devices every 15 seconds, pause when tab is hidden
    let interval: NodeJS.Timeout | null = null

    const startPolling = () => {
      if (!interval) {
        interval = setInterval(() => {
          fetchPending().catch(console.error)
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
        fetchPending().catch(console.error)
        startPolling()
      }
    }

    startPolling()
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      stopPolling()
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [fetchPending])

  const pendingPageCount = Math.max(1, Math.ceil(pendingTotal / PAGE_SIZE))

  // Multi-select for bulk adopt / reject (selection is per page and cleared when the list changes)
  const [selectedSerials, setSelectedSerials] = useState<Set<string>>(new Set())
  const [bulkRunning, setBulkRunning] = useState<"adopt" | "reject" | null>(null)
  const [bulkResult, setBulkResult] = useState<{ action: "adopt" | "reject"; response: BulkActionResponse } | null>(null)
  useEffect(() => { setSelectedSerials(new Set()) }, [pendingPage, pendingSource, debouncedPendingSearch])

  // Imported devices need an address before they can be adopted; agents always can
  const isAdoptable = (device: PendingDevice) => device.source === "agent" || !!device.ip_address
  const adoptableOnPage = pendingDevices.filter(isAdoptable)
  const allOnPageSelected = adoptableOnPage.length > 0 && adoptableOnPage.every((d) => selectedSerials.has(d.serial))

  const toggleSelected = (serial: string) => {
    setSelectedSerials((prev) => {
      const next = new Set(prev)
      if (next.has(serial)) next.delete(serial)
      else next.add(serial)
      return next
    })
  }

  const toggleSelectAllOnPage = () => {
    setSelectedSerials((prev) => {
      if (allOnPageSelected) {
        const next = new Set(prev)
        adoptableOnPage.forEach((d) => next.delete(d.serial))
        return next
      }
      return new Set([...prev, ...adoptableOnPage.map((d) => d.serial)])
    })
  }

  const runBulk = async (action: "adopt" | "reject") => {
    const serials = Array.from(selectedSerials)
    if (serials.length === 0) return
    const verb = action === "adopt" ? "Adopt" : "Reject"
    if (!confirm(`${verb} ${serials.length} selected device${serials.length === 1 ? "" : "s"}?${action === "adopt" ? " Names default to each device's identity." : ""}`)) return
    setBulkRunning(action)
    setBulkResult(null)
    setError(null)
    try {
      const response = action === "adopt" ? await api.adoptDevicesBulk(serials) : await api.rejectDevicesBulk(serials)
      setBulkResult({ action, response })
      setSelectedSerials(new Set())
      await fetchPending()
    } catch (err) {
      setError(err instanceof Error ? err.message : `Bulk ${action} failed`)
    } finally {
      setBulkRunning(null)
    }
  }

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
      setPendingTotal(t => Math.max(0, t - 1))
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
      setPendingTotal(t => Math.max(0, t - 1))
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
                  <div className="p-4 border-b border-border flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        aria-label="Select all adoptable devices on this page"
                        className="h-4 w-4 accent-foreground"
                        checked={allOnPageSelected}
                        disabled={adoptableOnPage.length === 0 || bulkRunning !== null}
                        onChange={toggleSelectAllOnPage}
                        title={adoptableOnPage.length === 0 ? "Nothing adoptable on this page" : allOnPageSelected ? "Clear page selection" : "Select all on this page"}
                      />
                      <Server className="h-4 w-4 text-muted-foreground" />
                      <h2 className="font-medium">Pending Devices</h2>
                      <span className="text-sm text-muted-foreground">({pendingTotal})</span>
                      {pendingLoading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                    </div>
                    {/* Source filter */}
                    <div className="flex items-center p-0.5 bg-secondary rounded-lg text-xs">
                      {(["all", "netbox", "kea", "agent"] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => changePendingSource(s)}
                          className={`px-2.5 py-1 rounded-md transition-colors ${
                            pendingSource === s ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {s === "all" ? "All" : s === "netbox" ? "NetBox" : s === "kea" ? "Kea" : "Agent"}
                        </button>
                      ))}
                    </div>
                    {/* Search */}
                    <div className="relative ml-auto w-full sm:w-64">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <input
                        type="text"
                        value={pendingSearch}
                        onChange={(e) => setPendingSearch(e.target.value)}
                        placeholder="Search name, IP, MAC, site..."
                        className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
                      />
                      {pendingSearch && (
                        <button onClick={() => setPendingSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Bulk action bar */}
                  {selectedSerials.size > 0 && (
                    <div className="px-4 py-2 border-b border-border bg-secondary/50 flex flex-wrap items-center gap-3 text-sm">
                      <span className="font-medium">{selectedSerials.size} selected</span>
                      <button
                        type="button"
                        onClick={() => runBulk("adopt")}
                        disabled={bulkRunning !== null}
                        className="flex items-center gap-1.5 px-3 py-1 text-sm font-medium bg-foreground text-background rounded-md hover:bg-foreground/90 disabled:opacity-50 transition-colors"
                      >
                        {bulkRunning === "adopt" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        Adopt selected
                      </button>
                      <button
                        type="button"
                        onClick={() => runBulk("reject")}
                        disabled={bulkRunning !== null}
                        className="flex items-center gap-1.5 px-3 py-1 text-sm font-medium border border-border text-muted-foreground rounded-md hover:bg-destructive/10 hover:text-destructive hover:border-destructive/50 disabled:opacity-50 transition-colors"
                      >
                        {bulkRunning === "reject" ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                        Reject selected
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedSerials(new Set())}
                        disabled={bulkRunning !== null}
                        className="ml-auto text-xs text-muted-foreground hover:text-foreground"
                      >
                        Clear selection
                      </button>
                      {bulkRunning === "adopt" && (
                        <span className="w-full text-xs text-muted-foreground">
                          Adopting… each device is contacted to read its identity, version and serial; this can take a few seconds per device.
                        </span>
                      )}
                    </div>
                  )}

                  {/* Bulk result */}
                  {bulkResult && (
                    <div className={`px-4 py-3 border-b border-border text-sm ${bulkResult.response.failed > 0 ? "bg-destructive/5" : "bg-secondary/40"}`}>
                      <div className="flex items-center justify-between gap-4">
                        <span>
                          {bulkResult.action === "adopt" ? "Adopted" : "Rejected"} {bulkResult.response.succeeded}
                          {bulkResult.response.failed > 0 && <span className="text-destructive">, {bulkResult.response.failed} failed</span>}
                        </span>
                        <button type="button" onClick={() => setBulkResult(null)} className="text-muted-foreground hover:text-foreground">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      {bulkResult.response.failed > 0 && (
                        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {bulkResult.response.results.filter((r) => !r.success).map((r) => (
                            <li key={r.serial}><span className="font-mono text-foreground">{r.serial}</span> — {r.error}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  <div className="divide-y divide-border">
                    {pendingDevices.length === 0 ? (
                      <div className="p-8 text-center text-muted-foreground">
                        {pendingSearch || pendingSource !== "all"
                          ? "No pending devices match the current filter."
                          : "No pending devices. Devices will appear here when they register with an enrollment key or are imported from NetBox / Kea."}
                      </div>
                    ) : (
                      pendingDevices.map((device) => (
                        <div key={device.id} className={`p-4 flex items-center gap-4 ${selectedSerials.has(device.serial) ? "bg-secondary/40" : ""}`}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${device.identity || device.serial}`}
                            className="h-4 w-4 accent-foreground shrink-0"
                            checked={selectedSerials.has(device.serial)}
                            disabled={!isAdoptable(device) || bulkRunning !== null}
                            onChange={() => toggleSelected(device.serial)}
                            title={!isAdoptable(device) ? "No IP address yet — cannot be adopted" : undefined}
                          />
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
                              {device.source === "netbox" && device.ip_source === "kea" && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500" title="NetBox has no primary IP for this device; the address comes from its Kea DHCP lease">
                                  <Network className="h-3 w-3" /> IP via Kea
                                </span>
                              )}
                              {device.source === "netbox" && !device.ip_address && (
                                <span className="px-1.5 py-0.5 rounded bg-destructive/10 text-destructive" title="No primary IP in NetBox and no matching Kea lease yet">
                                  no address
                                </span>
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
                              disabled={!isAdoptable(device)}
                              title={!isAdoptable(device) ? "No IP address yet — waiting for NetBox primary IP or a Kea lease" : undefined}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-foreground text-background rounded-md hover:bg-foreground/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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

                  {/* Pagination */}
                  {pendingTotal > PAGE_SIZE && (
                    <div className="p-3 border-t border-border flex items-center justify-between text-sm">
                      <span className="text-muted-foreground">
                        {pendingPage * PAGE_SIZE + 1}–{Math.min((pendingPage + 1) * PAGE_SIZE, pendingTotal)} of {pendingTotal}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingPage((p) => Math.max(0, p - 1))}
                          disabled={pendingPage === 0}
                          className="px-3 py-1 rounded-md border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground"
                        >
                          Previous
                        </button>
                        <span className="text-muted-foreground tabular-nums">{pendingPage + 1} / {pendingPageCount}</span>
                        <button
                          type="button"
                          onClick={() => setPendingPage((p) => Math.min(pendingPageCount - 1, p + 1))}
                          disabled={pendingPage >= pendingPageCount - 1}
                          className="px-3 py-1 rounded-md border border-border text-muted-foreground hover:text-foreground disabled:opacity-40 disabled:hover:text-muted-foreground"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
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
