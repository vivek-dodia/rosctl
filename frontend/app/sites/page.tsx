"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { useAuth } from "@/contexts/auth-context"
import { api, Site } from "@/lib/api"
import { filterAndSortSites, type SiteSortKey } from "@/lib/sites"
import { Loader2, Plus, Pencil, Trash2, Building2, MapPin, Router, Search, X, ArrowUp, ArrowDown, ArrowUpDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

function SortTh({ label, col, sort, onSort }: {
  label: string; col: SiteSortKey; sort: { key: SiteSortKey; dir: "asc" | "desc" }; onSort: (col: SiteSortKey) => void
}) {
  const active = sort.key === col
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown
  return (
    <th className="text-left p-3 text-xs font-medium text-muted-foreground" aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" onClick={() => onSort(col)} className={`inline-flex items-center gap-1 hover:text-foreground ${active ? "text-foreground" : ""}`}>
        {label}
        <Icon className={`h-3.5 w-3.5 ${active ? "" : "opacity-40"}`} />
      </button>
    </th>
  )
}

export default function SitesPage() {
  const { canManageDevices } = useAuth()
  const [sites, setSites] = useState<Site[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<{ key: SiteSortKey; dir: "asc" | "desc" }>({ key: "name", dir: "asc" })
  const handleSort = (key: SiteSortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "name" || key === "location" ? "asc" : "desc" }))
  const visible = useMemo(() => filterAndSortSites(sites, search, sort.key, sort.dir), [sites, search, sort])

  // Dialog states
  const [isCreateOpen, setIsCreateOpen] = useState(false)
  const [isEditOpen, setIsEditOpen] = useState(false)
  const [isDeleteOpen, setIsDeleteOpen] = useState(false)
  const [selectedSite, setSelectedSite] = useState<Site | null>(null)

  // Form states
  const [formName, setFormName] = useState("")
  const [formDescription, setFormDescription] = useState("")
  const [formLocation, setFormLocation] = useState("")
  const [formLoading, setFormLoading] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const fetchSites = async () => {
    try {
      setLoading(true)
      setError(null)
      const result = await api.getSites()
      setSites(result.sites)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch sites")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchSites()
  }, [])

  const resetForm = () => {
    setFormName("")
    setFormDescription("")
    setFormLocation("")
    setFormError(null)
  }

  const openCreateDialog = () => {
    resetForm()
    setIsCreateOpen(true)
  }

  const openEditDialog = (site: Site) => {
    setSelectedSite(site)
    setFormName(site.name)
    setFormDescription(site.description || "")
    setFormLocation(site.location || "")
    setFormError(null)
    setIsEditOpen(true)
  }

  const openDeleteDialog = (site: Site) => {
    setSelectedSite(site)
    setIsDeleteOpen(true)
  }

  const handleCreate = async () => {
    setFormLoading(true)
    setFormError(null)
    try {
      await api.createSite({
        name: formName,
        description: formDescription || undefined,
        location: formLocation || undefined,
      })
      setIsCreateOpen(false)
      fetchSites()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to create site")
    } finally {
      setFormLoading(false)
    }
  }

  const handleUpdate = async () => {
    if (!selectedSite) return
    setFormLoading(true)
    setFormError(null)
    try {
      const updateData: any = {}
      if (formName !== selectedSite.name) updateData.name = formName
      if (formDescription !== (selectedSite.description || "")) updateData.description = formDescription || undefined
      if (formLocation !== (selectedSite.location || "")) updateData.location = formLocation || undefined

      await api.updateSite(selectedSite.id, updateData)
      setIsEditOpen(false)
      fetchSites()
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to update site")
    } finally {
      setFormLoading(false)
    }
  }

  const handleDelete = async () => {
    if (!selectedSite) return
    try {
      await api.deleteSite(selectedSite.id)
      setIsDeleteOpen(false)
      fetchSites()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete site")
    }
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Sites</h1>
                <p className="text-sm font-medium text-muted-foreground">
                  {sites.length} site{sites.length !== 1 ? "s" : ""} configured
                  {search.trim() && ` · ${visible.length} shown`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search sites..."
                    aria-label="Search sites"
                    className="h-8 w-64 pl-9 pr-8 bg-secondary rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring transition-colors"
                  />
                  {search && (
                    <button onClick={() => setSearch("")} aria-label="Clear search" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
                {canManageDevices && (
                  <Button onClick={openCreateDialog} size="sm">
                    <Plus className="h-4 w-4 mr-1" />
                    Add Site
                  </Button>
                )}
              </div>
            </div>

            {loading ? (
              <div className="flex items-center justify-center h-32">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4">
                <p className="text-red-500 text-sm">{error}</p>
                <button onClick={() => fetchSites()} className="mt-2 text-sm text-foreground hover:underline">
                  Try again
                </button>
              </div>
            ) : sites.length === 0 ? (
              <div className="bg-card rounded-lg border border-border p-12 text-center">
                <Building2 className="h-12 w-12 mx-auto text-muted-foreground mb-3" />
                <p className="text-muted-foreground">No sites configured</p>
                <p className="text-sm text-muted-foreground mt-1">
                  Create a site to organize your devices by location
                </p>
              </div>
            ) : (
              <div className="bg-card rounded-lg border border-border overflow-hidden">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <SortTh label="Site" col="name" sort={sort} onSort={handleSort} />
                      <SortTh label="Location" col="location" sort={sort} onSort={handleSort} />
                      <SortTh label="Devices" col="devices" sort={sort} onSort={handleSort} />
                      <SortTh label="Status" col="offline" sort={sort} onSort={handleSort} />
                      <SortTh label="Created" col="created" sort={sort} onSort={handleSort} />
                      <th className="text-right p-3 text-xs font-medium text-muted-foreground">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.length === 0 && (
                      <tr><td colSpan={6} className="p-8 text-center text-sm text-muted-foreground">No sites match &ldquo;{search}&rdquo;</td></tr>
                    )}
                    {visible.map((site) => (
                      <tr key={site.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                        <td className="p-3">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded-md bg-foreground/10 flex items-center justify-center">
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <div>
                              <Link href={`/sites/${site.id}`} className="text-sm font-medium hover:underline">{site.name}</Link>
                              {site.description && (
                                <p className="text-xs text-muted-foreground line-clamp-1">{site.description}</p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          {site.location ? (
                            <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                              <MapPin className="h-3.5 w-3.5" />
                              <span>{site.location}</span>
                            </div>
                          ) : (
                            <span className="text-sm text-muted-foreground/50">-</span>
                          )}
                        </td>
                        <td className="p-3">
                          {site.device_count > 0 ? (
                            <Link
                              href={`/devices?site=${site.id}`}
                              title={`Show the devices at ${site.name}`}
                              className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-foreground/5 text-foreground hover:bg-foreground/10 hover:underline"
                            >
                              {site.device_count} device{site.device_count !== 1 ? "s" : ""}
                            </Link>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-foreground/5 text-muted-foreground">
                              0 devices
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          {site.offline_count > 0 ? (
                            <Link
                              href={`/devices?site=${site.id}&status=offline`}
                              title={`Show the offline devices at ${site.name}`}
                              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-red-500/10 text-red-600 dark:text-red-400 hover:underline"
                            >
                              <span className="h-1.5 w-1.5 rounded-full bg-red-500" />{site.offline_count} offline
                            </Link>
                          ) : site.online_count > 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />all online
                            </span>
                          ) : (
                            <span className="text-sm text-muted-foreground/50">-</span>
                          )}
                        </td>
                        <td className="p-3">
                          <span className="text-sm text-muted-foreground">
                            {new Date(site.created_at).toLocaleDateString()}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {site.router_device_id && (
                              <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0">
                                <Link
                                  href={`/devices/${site.router_device_id}?view=simple`}
                                  title={`Open the router${site.router_device_name ? ` (${site.router_device_name})` : ""}`}
                                  aria-label={`Open the router at ${site.name}`}
                                >
                                  <Router className="h-3.5 w-3.5" />
                                </Link>
                              </Button>
                            )}
                            {canManageDevices && (<>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditDialog(site)}
                                className="h-8 w-8 p-0"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openDeleteDialog(site)}
                                className="h-8 w-8 p-0 text-red-500 hover:text-red-600 hover:bg-red-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Create Site Dialog */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add New Site</DialogTitle>
            <DialogDescription>
              Create a new site to organize your devices by location.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="name">Name</Label>
              <Input
                id="name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Main Office, Data Center 1"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="location">Location (optional)</Label>
              <Input
                id="location"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="e.g., New York, Building A"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description (optional)</Label>
              <Textarea
                id="description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Add any notes about this site..."
                rows={3}
              />
            </div>
            {formError && (
              <p className="text-sm text-red-500">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={formLoading || !formName}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Create Site
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Site Dialog */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Site</DialogTitle>
            <DialogDescription>
              Update site details.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-name">Name</Label>
              <Input
                id="edit-name"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Site name"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-location">Location (optional)</Label>
              <Input
                id="edit-location"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                placeholder="e.g., New York, Building A"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-description">Description (optional)</Label>
              <Textarea
                id="edit-description"
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                placeholder="Add any notes about this site..."
                rows={3}
              />
            </div>
            {formError && (
              <p className="text-sm text-red-500">{formError}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsEditOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleUpdate} disabled={formLoading || !formName}>
              {formLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Site</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete &quot;{selectedSite?.name}&quot;?
              {selectedSite && selectedSite.device_count > 0 && (
                <span className="block mt-2 text-amber-500">
                  This site has {selectedSite.device_count} device{selectedSite.device_count !== 1 ? "s" : ""}.
                  They will be unassigned from this site.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-red-500 hover:bg-red-600"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
