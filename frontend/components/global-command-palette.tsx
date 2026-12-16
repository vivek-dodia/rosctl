"use client"

import * as React from "react"
import { useCallback, useEffect, useState } from "react"
import { useRouter, usePathname } from "next/navigation"
import {
  Zap,
  Settings,
  UserPlus,
  Building2,
  Router,
  Network,
  Server,
  Loader2,
  ArrowRight,
  Users,
  Phone,
  Ticket,
} from "lucide-react"
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command"
import { api, Device, Site, type GlobalSearchResponse } from "@/lib/api"
import { circuitShort } from "@/components/kea/relay-ports"
import { useAuth } from "@/contexts/auth-context"

// From this many characters the server is asked; below it the palette filters its own short lists
const SERVER_SEARCH_MIN = 2
// cmdk filters items by `value`; server results carry this marker so the filter lets them through
const SERVER_RESULT = "result:"

interface GlobalCommandPaletteProps {
  // Allow parent to control open state (for pages that have their own command palette)
  disabled?: boolean
}

export function GlobalCommandPalette({ disabled = false }: GlobalCommandPaletteProps) {
  const [open, setOpen] = useState(false)
  const [devices, setDevices] = useState<Device[]>([])
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(false)
  // What is typed, and the server's matches for it (devices beyond the first 200, MACs, leases, prefixes)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<GlobalSearchResponse | null>(null)
  const [searching, setSearching] = useState(false)
  const router = useRouter()
  const pathname = usePathname()
  const { isAuthenticated } = useAuth()

  // Don't render on device detail pages (they have their own command palette)
  const isDeviceDetailPage = pathname?.startsWith("/devices/") && pathname !== "/devices"

  // Fetch devices and sites when palette opens
  useEffect(() => {
    if (open && isAuthenticated && !isDeviceDetailPage) {
      setLoading(true)
      Promise.all([
        api.getDevices({ limit: 200, sort: "name", order: "asc" }), // palette index: max page, by name
        api.getSites(),
      ])
        .then(([devicesResult, sitesResult]) => {
          setDevices(devicesResult.devices)
          setSites(sitesResult.sites)
        })
        .catch((err) => {
          console.error("Failed to fetch data:", err)
        })
        .finally(() => {
          setLoading(false)
        })
    }
  }, [open, isAuthenticated, isDeviceDetailPage])

  // Ask the server once typing pauses; a reply for an older query is dropped
  const searchTerm = query.trim()
  const serverSearch = searchTerm.length >= SERVER_SEARCH_MIN
  useEffect(() => {
    if (!open || !serverSearch) {
      setResults(null)
      setSearching(false)
      return
    }
    let stale = false
    setSearching(true)
    const handle = setTimeout(() => {
      api.globalSearch(searchTerm)
        .then((r) => { if (!stale) setResults(r) })
        .catch(() => { if (!stale) setResults(null) })
        .finally(() => { if (!stale) setSearching(false) })
    }, 200)
    return () => { stale = true; clearTimeout(handle) }
  }, [open, serverSearch, searchTerm])

  // Start empty each time the palette opens
  useEffect(() => { if (!open) setQuery("") }, [open])

  // Keyboard shortcut
  useEffect(() => {
    if (disabled || isDeviceDetailPage || !isAuthenticated) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        setOpen(true)
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [disabled, isDeviceDetailPage, isAuthenticated])

  // Listen for custom event to open palette (from header button)
  useEffect(() => {
    if (disabled || isDeviceDetailPage || !isAuthenticated) return

    const handleOpenPalette = () => setOpen(true)
    window.addEventListener("open-global-command-palette", handleOpenPalette)
    return () => window.removeEventListener("open-global-command-palette", handleOpenPalette)
  }, [disabled, isDeviceDetailPage, isAuthenticated])

  // Custom filter for better search relevance
  const customFilter = useCallback((value: string, search: string): number => {
    const valueLower = value.toLowerCase()
    const searchLower = search.toLowerCase().trim()

    if (!searchLower) return 1

    // Server results were already matched by the API (on fields that are not in `value`)
    if (value.startsWith(SERVER_RESULT)) return 1

    const parts = valueLower.split(' ')
    const label = parts[0] || ''

    // Exact match on label
    if (label === searchLower) return 1

    // Label starts with search term
    if (label.startsWith(searchLower)) return 0.9

    // Any word starts with search term
    if (parts.some(part => part.startsWith(searchLower))) return 0.8

    // Label contains search term
    if (label.includes(searchLower)) return 0.7

    // Any part contains search term
    if (valueLower.includes(searchLower)) return 0.6

    return 0
  }, [])

  const handleSelectDevice = useCallback((deviceId: number) => {
    router.push(`/devices/${deviceId}`)
    setOpen(false)
  }, [router])

  const handleSelectAction = useCallback((action: string) => {
    switch (action) {
      case "devices":
        router.push("/devices")
        break
      case "settings":
        router.push("/settings")
        break
      case "enrollment":
        router.push("/enrollment")
        break
    }
    setOpen(false)
  }, [router])

  const handleSelectSite = useCallback((siteId: number) => {
    router.push(`/sites/${siteId}`)
    setOpen(false)
  }, [router])

  const goTo = useCallback((href: string) => {
    router.push(href)
    setOpen(false)
  }, [router])

  // Get display name for device
  const getDeviceName = (device: Device) => device.identity || device.name || device.host || "Unknown"

  // Build search value for device (includes name, site, tags for searching)
  const getDeviceSearchValue = (device: Device) => {
    const parts = [
      getDeviceName(device),
      device.site_name || '',
      device.host || '',
      device.board || '',
      ...(device.tags || []),
    ]
    return parts.join(' ')
  }

  // Don't render if on device detail page or not authenticated
  if (isDeviceDetailPage || !isAuthenticated) {
    return null
  }

  return (
    <CommandDialog open={open} onOpenChange={setOpen} filter={customFilter}>
      <CommandInput placeholder="Search devices, MAC or IP addresses, leases, sites..." value={query} onValueChange={setQuery} />
      <CommandList>
        {!searching && (
          <CommandEmpty>
            <div className="flex flex-col items-center gap-2">
              <Zap className="h-10 w-10 text-muted-foreground/30" />
              <p>No results found.</p>
              <p className="text-xs text-muted-foreground/50">Try a device name, a MAC or IP address, a hostname, or pon 3</p>
            </div>
          </CommandEmpty>
        )}

        {/* Quick Actions */}
        <CommandGroup heading="Quick Actions">
          <CommandItem
            value="devices all routers list"
            onSelect={() => handleSelectAction("devices")}
          >
            <Router className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">All Devices</span>
          </CommandItem>
          <CommandItem
            value="settings preferences configuration"
            onSelect={() => handleSelectAction("settings")}
          >
            <Settings className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">Settings</span>
          </CommandItem>
          <CommandItem
            value="enrollment add new device register"
            onSelect={() => handleSelectAction("enrollment")}
          >
            <UserPlus className="h-4 w-4 text-muted-foreground" />
            <span className="font-medium">Device Enrollment</span>
          </CommandItem>
        </CommandGroup>

        {serverSearch ? (
          <>
            {searching && !results && (
              <div className="py-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Searching...
              </div>
            )}

            {results && results.devices.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Devices">
                  {results.devices.map((device) => (
                    <CommandItem key={device.id} value={`${SERVER_RESULT}device-${device.id}`} onSelect={() => handleSelectDevice(device.id)}>
                      <Server className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">{device.name}</span>
                          <span className={`w-1.5 h-1.5 rounded-full ${device.status === "online" ? "bg-foreground" : "bg-muted-foreground/30"}`} />
                        </div>
                        <div className="text-xs text-muted-foreground/60 truncate">
                          {[device.matched_mac && `MAC ${device.matched_mac}`, device.host, device.site_name].filter(Boolean).join(" • ")}
                        </div>
                      </div>
                      {device.board && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground/60 font-mono">{device.board}</span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {results && results.leases.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading={`DHCP leases (${results.lease_total.toLocaleString()})`}>
                  {results.leases.map((lease) => (
                    <CommandItem key={lease.id} value={`${SERVER_RESULT}lease-${lease.id}`} onSelect={() => goTo(`/kea-leases?q=${encodeURIComponent(lease.mac)}`)}>
                      <Network className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-medium font-mono text-[13px]">{lease.ip_address}</span>
                          <span className="font-mono text-xs text-muted-foreground">{lease.mac}</span>
                          {lease.hostname && <span className="text-xs text-muted-foreground truncate">{lease.hostname}</span>}
                        </div>
                        <div className="text-xs text-muted-foreground/60 truncate">
                          {[lease.circuit_id && circuitShort(lease.circuit_id), lease.site_name, lease.prefix, lease.vendor].filter(Boolean).join(" • ") || "no relay information"}
                        </div>
                      </div>
                    </CommandItem>
                  ))}
                  {results.lease_total > results.leases.length && (
                    <CommandItem value={`${SERVER_RESULT}lease-all`} onSelect={() => goTo(`/kea-leases?q=${encodeURIComponent(searchTerm)}`)}>
                      <ArrowRight className="h-4 w-4 text-muted-foreground" />
                      <span>See all {results.lease_total.toLocaleString()} matching leases</span>
                    </CommandItem>
                  )}
                </CommandGroup>
              </>
            )}

            {results && results.units.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Customers">
                  {results.units.map((unit) => (
                    <CommandItem key={unit.id} value={`${SERVER_RESULT}unit-${unit.id}`} onSelect={() => goTo(`/customers/${unit.id}`)}>
                      <Users className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="font-medium truncate">Unit {unit.unit} <span className="text-muted-foreground font-normal">· {unit.site_name}</span></span>
                        <span className="text-xs text-muted-foreground/60 truncate">
                          {[unit.contact_name, unit.contact_phone].filter(Boolean).join(" • ") || unit.name}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {results && results.callers.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Calls">
                  {results.callers.map((caller) => (
                    <CommandItem key={caller.number} value={`${SERVER_RESULT}caller-${caller.number}`} onSelect={() => goTo(`/calls?state=all&q=${caller.number}`)}>
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium tabular-nums flex-1">{caller.display ?? caller.number}</span>
                      <span className="text-xs text-muted-foreground/50">{caller.calls} {caller.calls === 1 ? "call" : "calls"}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {results && results.tickets.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Tickets">
                  {results.tickets.map((ticket) => (
                    <CommandItem key={ticket.id} value={`${SERVER_RESULT}ticket-${ticket.id}`} onSelect={() => goTo(`/tickets/${ticket.id}`)}>
                      <Ticket className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="font-medium truncate"><span className="text-muted-foreground font-normal tabular-nums">{ticket.identifier}</span> {ticket.title}</span>
                        {(ticket.unit || ticket.contact_name) && (
                          <span className="text-xs text-muted-foreground/60 truncate">{[ticket.unit, ticket.contact_name].filter(Boolean).join(" • ")}</span>
                        )}
                      </div>
                      {ticket.done && <span className="text-xs text-muted-foreground/50">closed</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {results && results.prefixes.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Prefixes">
                  {results.prefixes.map((prefix) => (
                    <CommandItem key={prefix.id} value={`${SERVER_RESULT}prefix-${prefix.id}`} onSelect={() => goTo(`/kea-leases/${prefix.id}`)}>
                      <Network className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="font-medium font-mono text-[13px]">{prefix.prefix}</span>
                        <span className="text-xs text-muted-foreground/60 truncate">{[prefix.site_name, prefix.vlan].filter(Boolean).join(" • ")}</span>
                      </div>
                      <span className="text-xs text-muted-foreground/50">{prefix.active_leases.toLocaleString()} leases</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {results && results.sites.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading="Sites">
                  {results.sites.map((site) => (
                    <CommandItem key={site.id} value={`${SERVER_RESULT}site-${site.id}`} onSelect={() => handleSelectSite(site.id)}>
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="font-medium truncate">{site.name}</span>
                        {site.location && <span className="text-xs text-muted-foreground/60">{site.location}</span>}
                      </div>
                      <span className="text-xs text-muted-foreground/50">{site.device_count} {site.device_count === 1 ? "device" : "devices"}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </>
        ) : loading ? (
          <CommandGroup heading="Loading...">
            <div className="py-6 text-center text-sm text-muted-foreground">
              Loading devices and sites...
            </div>
          </CommandGroup>
        ) : (
          <>
            {/* Sites */}
            {sites.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading={`Sites (${sites.length})`}>
                  {sites.map((site) => (
                    <CommandItem
                      key={site.id}
                      value={`site ${site.name} ${site.location || ''}`}
                      onSelect={() => handleSelectSite(site.id)}
                    >
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <span className="font-medium truncate">{site.name}</span>
                        {site.location && (
                          <span className="text-xs text-muted-foreground/60">{site.location}</span>
                        )}
                      </div>
                      <span className="text-xs text-muted-foreground/50">
                        {site.device_count} {site.device_count === 1 ? 'device' : 'devices'}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}

            {/* Devices grouped by site */}
            {devices.length > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup heading={`Devices (${devices.length})`}>
                  {devices.map((device) => (
                    <CommandItem
                      key={device.id}
                      value={getDeviceSearchValue(device)}
                      onSelect={() => handleSelectDevice(device.id)}
                    >
                      <div className="flex flex-col gap-0.5 flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-medium truncate">{getDeviceName(device)}</span>
                          <span className={`w-1.5 h-1.5 rounded-full ${device.status === "online" ? "bg-foreground" : "bg-muted-foreground/30"}`} />
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground/60">
                          {device.host && <span>{device.host}</span>}
                          {device.site_name && (
                            <>
                              <span>•</span>
                              <span>{device.site_name}</span>
                            </>
                          )}
                          {device.tags && device.tags.length > 0 && (
                            <>
                              <span>•</span>
                              <span>
                                {device.tags.slice(0, 2).join(", ")}
                                {device.tags.length > 2 && ` +${device.tags.length - 2}`}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      {device.board && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted/50 text-muted-foreground/60 font-mono">
                          {device.board}
                        </span>
                      )}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </>
        )}
      </CommandList>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-border/30 px-4 py-3 text-xs text-muted-foreground/50">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↑</kbd>
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↓</kbd>
            <span>Navigate</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">↵</kbd>
            <span>Select</span>
          </span>
          <span className="flex items-center gap-1.5">
            <kbd className="px-1.5 py-0.5 rounded bg-muted/40 border border-border/20">esc</kbd>
            <span>Close</span>
          </span>
        </div>
        <span className="text-muted-foreground/40">
          {sites.length} sites • {devices.length} devices
        </span>
      </div>
    </CommandDialog>
  )
}
