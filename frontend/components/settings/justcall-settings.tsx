"use client"

import { useEffect, useState } from "react"
import { ChevronDown, Loader2, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api } from "@/lib/api"

/** Settings for copying the phone system's call log: on/off, API key and secret, how often. */
export function JustCallSettings() {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [enabled, setEnabled] = useState(false)
  const [keySet, setKeySet] = useState(false)
  const [secretSet, setSecretSet] = useState(false)
  const [apiKey, setApiKey] = useState("")
  const [apiSecret, setApiSecret] = useState("")
  const [interval, setIntervalMinutes] = useState("5")
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    api.getSettings()
      .then((s) => {
        setEnabled(s.justcall_enabled)
        setKeySet(s.justcall_api_key_set)
        setSecretSet(s.justcall_api_secret_set)
        setIntervalMinutes(s.justcall_sync_interval)
      })
      .catch(() => setMessage({ ok: false, text: "Could not load the JustCall settings" }))
      .finally(() => setLoading(false))
  }, [])

  const save = async () => {
    setSaving(true)
    setMessage(null)
    try {
      // The key and secret are only sent when something was typed, so saving never clears them
      const s = await api.updateSettings({
        justcall_enabled: enabled,
        justcall_sync_interval: interval,
        ...(apiKey.trim() ? { justcall_api_key: apiKey.trim() } : {}),
        ...(apiSecret.trim() ? { justcall_api_secret: apiSecret.trim() } : {}),
      })
      setKeySet(s.justcall_api_key_set)
      setSecretSet(s.justcall_api_secret_set)
      setIntervalMinutes(s.justcall_sync_interval)
      setApiKey("")
      setApiSecret("")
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
      const r = await api.testJustCall()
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
          <h2 className="text-lg font-medium">JustCall</h2>
          <p className="text-sm text-muted-foreground">Copy the support lines&apos; call log and match calls to units</p>
        </div>
        <ChevronDown className={`h-5 w-5 text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (loading ? (
        <div className="flex items-center justify-center h-20"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <div className="bg-card rounded-lg border border-border p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Phone className="h-5 w-5 text-muted-foreground" />
              <div>
                <Label htmlFor="justcall-enabled" className="text-sm font-medium">Enable call sync</Label>
                <p className="text-xs text-muted-foreground">Calls appear on the Calls page and on each unit</p>
              </div>
            </div>
            <input id="justcall-enabled" type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-5 w-5" />
          </div>

          <div className="space-y-4 pt-2 border-t border-border">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="justcall-key">API key</Label>
                <Input id="justcall-key" type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={keySet ? "Saved. Type to replace" : "From JustCall → APIs and Webhooks"} autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="justcall-secret">API secret</Label>
                <Input id="justcall-secret" type="password" value={apiSecret} onChange={(e) => setApiSecret(e.target.value)} placeholder={secretSet ? "Saved. Type to replace" : ""} autoComplete="off" />
                <p className="text-xs text-muted-foreground">Both are stored encrypted and never shown again</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="justcall-interval">Sync interval</Label>
              <div className="flex items-center gap-2">
                <Input id="justcall-interval" value={interval} onChange={(e) => setIntervalMinutes(e.target.value)} placeholder="5" className="w-20" inputMode="numeric" />
                <span className="text-sm text-muted-foreground">minutes</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2 border-t border-border">
            <Button size="sm" onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Save</Button>
            <Button size="sm" variant="outline" onClick={test} disabled={testing || !(keySet && secretSet)}>
              {testing && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Test connection
            </Button>
            {message && <span className={`text-sm ${message.ok ? "text-muted-foreground" : "text-destructive"}`}>{message.text}</span>}
          </div>
        </div>
      ))}
    </div>
  )
}
