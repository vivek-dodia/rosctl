"use client"

import { useEffect, useState } from "react"
import { Check, Loader2, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { api, type CallUnit } from "@/lib/api"
import { cn } from "@/lib/utils"

/** Search for a unit by site, number, account or contact and pick one. */
export function UnitPicker({ id, picked, onPick, autoFocus }: { id: string; picked: CallUnit | null; onPick: (unit: CallUnit) => void; autoFocus?: boolean }) {
  const [search, setSearch] = useState("")
  const [results, setResults] = useState<CallUnit[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const text = search.trim()
    if (!text) {
      setResults([])
      return
    }
    let stale = false
    setSearching(true)
    const handle = setTimeout(async () => {
      try {
        const found = await api.getUnits({ search: text, limit: 8 })
        if (!stale) setResults(found.units.map((u) => ({ id: u.id, unit: u.unit, name: u.name, site_id: u.site_id, site_name: u.site_name })))
      } catch {
        if (!stale) setResults([])
      } finally {
        if (!stale) setSearching(false)
      }
    }, 200)
    return () => { stale = true; clearTimeout(handle) }
  }, [search])

  return (
    <div className="grid gap-1.5">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input id={id} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by site and unit, e.g. 000027 214" className="pl-9" autoFocus={autoFocus} autoComplete="off" />
        {searching && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
      </div>
      {results.length > 0 && (
        <ul className="max-h-44 overflow-y-auto rounded-lg border border-border divide-y divide-border">
          {results.map((u) => (
            <li key={u.id}>
              <button
                type="button"
                onClick={() => { onPick(u); setSearch("") }}
                className={cn("w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-secondary", picked?.id === u.id && "bg-secondary")}
              >
                <span>Unit {u.unit} <span className="text-muted-foreground">· {u.site_name}</span></span>
                <span className="flex items-center gap-2">
                  <code className="text-xs text-muted-foreground">{u.name}</code>
                  {picked?.id === u.id && <Check className="h-4 w-4" />}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {search.trim() && !searching && results.length === 0 && <p className="text-xs text-muted-foreground">No units match.</p>}
    </div>
  )
}
