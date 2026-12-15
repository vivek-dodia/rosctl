"use client"

import { useEffect, useState } from "react"
import { ChevronDown, Loader2, Ticket } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"

/** Settings for tickets: where Vikunja is, the API token rosctl uses, and which project holds the tickets. */
export function VikunjaSettings() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(false)
  const [url, setUrl] = useState("")
  const [tokenSet, setTokenSet] = useState(false)
  const [token, setToken] = useState("")
  const [project, setProject] = useState("")
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    api.getSettings()
      .then((s) => {
        setEnabled(s.vikunja_enabled)
        setUrl(s.vikunja_url)
        setTokenSet(s.vikunja_api_token_set)
        setProject(s.vikunja_project_id)
      })
      .catch(() => setMessage({ ok: false, text: "Could not load the Vikunja settings" }))
      .finally(() => setLoading(false))
  }, [])

  const save = async () => {
    setSaving(true)
    setMessage(null)
    try {
      // The token is only sent when something was typed, so saving never clears it
      const s = await api.updateSettings({
        vikunja_enabled: enabled,
        vikunja_url: url.trim(),
        vikunja_project_id: project.trim(),
        ...(token.trim() ? { vikunja_api_token: token.trim() } : {}),
      })
      setUrl(s.vikunja_url)
      setTokenSet(s.vikunja_api_token_set)
      setProject(s.vikunja_project_id)
      setToken("")
      setMessage({ ok: true, text: "Saved" })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Could not save" })
    } finally {
      setSaving(false)
    }
  }

  const test = async () => {
    setTesting(true)
    setMessage(null)
    try {
      const r = await api.testVikunja()
      setMessage({ ok: r.success, text: r.message })
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Test failed" })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-4">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex items-center justify-between w-full text-left">
        <div>
          <h2 className="text-lg font-medium">Tickets (Vikunja)</h2>
          <p className="text-sm text-muted-foreground">Store support tickets as tasks in a Vikunja project</p>
        </div>
        <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (loading ? (
        <div className="flex items-center justify-center h-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="bg-card rounded-lg border border-border p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Ticket className="h-5 w-5 text-muted-foreground" />
              <div>
                <Label htmlFor="vikunja-enabled" className="text-sm font-medium">Enable tickets</Label>
                <p className="text-xs text-muted-foreground">Tickets appear on the Tickets page, on calls and on each unit</p>
              </div>
            </div>
            <input id="vikunja-enabled" type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-5 w-5" />
          </div>

          <div className="space-y-4 pt-2 border-t border-border">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="vikunja-url">Vikunja address</Label>
                <Input id="vikunja-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://vikunja:3456" autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="vikunja-project">Project number</Label>
                <Input id="vikunja-project" value={project} onChange={(e) => setProject(e.target.value)} placeholder="2" className="w-28" inputMode="numeric" />
                <p className="text-xs text-muted-foreground">The number in the project&apos;s address in Vikunja: /projects/2</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="vikunja-token">API token</Label>
              <Input id="vikunja-token" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={tokenSet ? "Saved. Type to replace" : "From Vikunja → Settings → API Tokens"} autoComplete="off" />
              <p className="text-xs text-muted-foreground">Needs tasks, task comments and projects. Stored encrypted and never shown again.</p>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 border-t border-border">
            <Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save</Button>
            <Button size="sm" variant="outline" onClick={test} disabled={testing || !tokenSet}>
              {testing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Test connection
            </Button>
            {message && <span className={`text-sm ${message.ok ? "text-muted-foreground" : "text-destructive"}`}>{message.text}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
