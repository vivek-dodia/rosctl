"use client"

import { useState, useEffect, useCallback, useRef, useMemo, Fragment } from "react"
import {
  Waypoints,
  Terminal as TerminalIcon,
  Search,
  RefreshCw,
  Loader2,
  X,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Link as LinkIcon,
  Copy,
  Check,
  Maximize2,
  Minimize2,
} from "lucide-react"
import { useTheme } from "next-themes"
import { api, type RomonPeer, type CredentialSet } from "@/lib/api"
import NextLink from "next/link"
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { SectionError } from "@/components/section-error"
import { Status } from "@/components/ui/status"
import { cn } from "@/lib/utils"

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000)
  if (seconds < 60) return "just now"
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function CopyableMac({ mac }: { mac: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        navigator.clipboard.writeText(mac)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      className="inline-flex items-center gap-1 group"
      title="Copy MAC address"
    >
      <code className="text-xs font-mono bg-foreground/5 px-1.5 py-0.5 rounded">
        {mac}
      </code>
      {copied ? (
        <Check className="h-3 w-3 text-green-500" />
      ) : (
        <Copy className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
      )}
    </button>
  )
}

// Terminal themes (matching terminal.tsx)
const darkTheme = {
  background: "#0c0c0c",
  foreground: "#cccccc",
  cursor: "#f8f8f2",
  cursorAccent: "#0c0c0c",
  selectionBackground: "#44475a",
  selectionForeground: "#f8f8f2",
  black: "#21222c",
  red: "#ff5555",
  green: "#50fa7b",
  yellow: "#f1fa8c",
  blue: "#bd93f9",
  magenta: "#ff79c6",
  cyan: "#8be9fd",
  white: "#f8f8f2",
  brightBlack: "#6272a4",
  brightRed: "#ff6e6e",
  brightGreen: "#69ff94",
  brightYellow: "#ffffa5",
  brightBlue: "#d6acff",
  brightMagenta: "#ff92df",
  brightCyan: "#a4ffff",
  brightWhite: "#ffffff",
}

const lightTheme = {
  background: "#fafafa",
  foreground: "#383a42",
  cursor: "#526eff",
  cursorAccent: "#fafafa",
  selectionBackground: "#e5e5e6",
  selectionForeground: "#383a42",
  black: "#383a42",
  red: "#e45649",
  green: "#50a14f",
  yellow: "#c18401",
  blue: "#4078f2",
  magenta: "#a626a4",
  cyan: "#0184bc",
  white: "#fafafa",
  brightBlack: "#4f525e",
  brightRed: "#e06c75",
  brightGreen: "#98c379",
  brightYellow: "#e5c07b",
  brightBlue: "#61afef",
  brightMagenta: "#c678dd",
  brightCyan: "#56b6c2",
  brightWhite: "#ffffff",
}

// Cache xterm modules at module level
let xtermModulesCache: {
  Terminal: typeof import("@xterm/xterm").Terminal
  FitAddon: typeof import("@xterm/addon-fit").FitAddon
} | null = null
let xtermModulesPromise: Promise<NonNullable<typeof xtermModulesCache>> | null = null

async function getXtermModules() {
  if (xtermModulesCache) return xtermModulesCache
  if (xtermModulesPromise) return xtermModulesPromise
  xtermModulesPromise = (async () => {
    const [{ Terminal }, { FitAddon }] = await Promise.all([
      import("@xterm/xterm"),
      import("@xterm/addon-fit"),
    ])
    await import("@xterm/xterm/css/xterm.css")
    xtermModulesCache = { Terminal, FitAddon } as NonNullable<typeof xtermModulesCache>
    return xtermModulesCache
  })()
  return xtermModulesPromise
}

interface RomonSectionProps {
  deviceId: number
  refreshKey?: number
}

interface TerminalDialogState {
  open: boolean
  peer: RomonPeer | null
  phase: "auth" | "connecting" | "connected" | "disconnected" | "error"
  error: string | null
  progressMessage: string | null
}

type SortKey = "identity" | "address" | "cost" | "hops" | "version" | "is_active"
type SortDir = "asc" | "desc"

export function RomonSection({ deviceId, refreshKey }: RomonSectionProps) {
  const [peers, setPeers] = useState<RomonPeer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [discovering, setDiscovering] = useState(false)
  const [discoveredAt, setDiscoveredAt] = useState<string | null>(null)
  const [expandedRows, setExpandedRows] = useState<Set<number>>(new Set())
  const [sortKey, setSortKey] = useState<SortKey>("identity")
  const [sortDir, setSortDir] = useState<SortDir>("asc")
  const [isTermFullscreen, setIsTermFullscreen] = useState(false)

  // Terminal dialog state
  const [terminalState, setTerminalState] = useState<TerminalDialogState>({
    open: false,
    peer: null,
    phase: "auth",
    error: null,
    progressMessage: null,
  })
  const [termUsername, setTermUsername] = useState("admin")
  const [termPassword, setTermPassword] = useState("")
  const [sshCredentials, setSshCredentials] = useState<CredentialSet[]>([])
  const [selectedCredentialId, setSelectedCredentialId] = useState<number | null>(null)

  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"

  // Terminal refs
  const terminalRef = useRef<HTMLDivElement>(null)
  const xtermRef = useRef<InstanceType<typeof import("@xterm/xterm").Terminal> | null>(null)
  const fitAddonRef = useRef<InstanceType<typeof import("@xterm/addon-fit").FitAddon> | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const resizeCleanupRef = useRef<(() => void) | null>(null)
  const isConnectingRef = useRef(false)

  const toggleRow = useCallback((id: number) => {
    setExpandedRows(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleSort = useCallback((key: SortKey) => {
    setSortKey(prev => {
      if (prev === key) {
        setSortDir(d => d === "asc" ? "desc" : "asc")
        return key
      }
      setSortDir("asc")
      return key
    })
  }, [])

  const filteredAndSorted = useMemo(() => {
    let result = peers
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      result = result.filter(p =>
        p.identity?.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q) ||
        p.board?.toLowerCase().includes(q) ||
        p.version?.toLowerCase().includes(q) ||
        p.path?.toLowerCase().includes(q)
      )
    }
    result = [...result].sort((a, b) => {
      let cmp = 0
      switch (sortKey) {
        case "identity":
          cmp = (a.identity || "").localeCompare(b.identity || "")
          break
        case "address":
          cmp = a.address.localeCompare(b.address)
          break
        case "cost":
          cmp = (a.cost ?? 9999) - (b.cost ?? 9999)
          break
        case "hops":
          cmp = (a.hops ?? 9999) - (b.hops ?? 9999)
          break
        case "version":
          cmp = (a.version || "").localeCompare(b.version || "")
          break
        case "is_active":
          cmp = (a.is_active ? 0 : 1) - (b.is_active ? 0 : 1)
          break
      }
      return sortDir === "asc" ? cmp : -cmp
    })
    return result
  }, [peers, searchQuery, sortKey, sortDir])

  const fetchPeers = useCallback(async (showLoading = false) => {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      const result = await api.getRomonPeers(deviceId)
      setPeers(result.peers)
      setDiscoveredAt(result.discovered_at)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch RoMON peers")
    } finally {
      setLoading(false)
    }
  }, [deviceId])

  const handleDiscover = useCallback(async () => {
    setDiscovering(true)
    setError(null)
    try {
      const result = await api.discoverRomonPeers(deviceId)
      setPeers(result.peers)
      setDiscoveredAt(result.discovered_at)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Discovery failed")
    } finally {
      setDiscovering(false)
    }
  }, [deviceId])

  useEffect(() => { fetchPeers(true) }, [fetchPeers])

  useEffect(() => {
    if (refreshKey && refreshKey > 0) fetchPeers(false)
  }, [refreshKey, fetchPeers])

  // Cleanup terminal on dialog close
  const cleanupTerminal = useCallback(() => {
    if (wsRef.current) { wsRef.current.close(); wsRef.current = null }
    if (xtermRef.current) {
      try { xtermRef.current.dispose() } catch { /* ignore */ }
      xtermRef.current = null
    }
    fitAddonRef.current = null
    if (resizeCleanupRef.current) { resizeCleanupRef.current(); resizeCleanupRef.current = null }
  }, [])

  const handleOpenTerminal = useCallback((peer: RomonPeer) => {
    setTermUsername("admin")
    setTermPassword("")
    setSelectedCredentialId(null)
    setTerminalState({ open: true, peer, phase: "auth", error: null, progressMessage: null })
    // Load SSH credentials
    api.getCredentialSets("ssh").then(res => setSshCredentials(res.credentials)).catch(() => {})
  }, [])

  const handleCloseTerminal = useCallback(() => {
    cleanupTerminal()
    setIsTermFullscreen(false)
    setTerminalState({ open: false, peer: null, phase: "auth", error: null, progressMessage: null })
  }, [cleanupTerminal])

  const handleTerminalReconnect = useCallback(() => {
    cleanupTerminal()
    // handleTerminalConnect will be called after state update triggers re-render
    setTerminalState(prev => ({ ...prev, phase: "auth", error: null }))
  }, [cleanupTerminal])

  const handleTerminalCopy = useCallback(() => {
    if (xtermRef.current) {
      const selection = xtermRef.current.getSelection()
      if (selection) navigator.clipboard.writeText(selection)
    }
  }, [])

  const handleTerminalConnect = useCallback(async () => {
    if (!terminalState.peer) return
    if (!selectedCredentialId && !termPassword) return
    if (isConnectingRef.current) return
    isConnectingRef.current = true
    const peer = terminalState.peer
    setTerminalState(prev => ({ ...prev, phase: "connecting", error: null, progressMessage: "Opening connection..." }))

    try {
      const { Terminal: XTerm, FitAddon } = await getXtermModules()
      await new Promise(resolve => setTimeout(resolve, 150))
      if (!terminalRef.current) {
        setTerminalState(prev => ({ ...prev, phase: "error", error: "Terminal container not ready" }))
        return
      }
      terminalRef.current.innerHTML = ""

      const currentTheme = isDark ? darkTheme : lightTheme
      const term = new XTerm({
        cursorBlink: true, cursorStyle: "bar", fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', 'Monaco', 'Inconsolata', 'Roboto Mono', monospace",
        fontWeight: "400", letterSpacing: 0, lineHeight: 1.2, theme: currentTheme,
        allowProposedApi: true, scrollback: 5000, tabStopWidth: 4,
      })
      const fitAddon = new FitAddon()
      term.loadAddon(fitAddon)
      term.open(terminalRef.current)
      xtermRef.current = term
      fitAddonRef.current = fitAddon
      requestAnimationFrame(() => { try { fitAddon.fit() } catch { /* ignore */ } })

      api.reloadToken()
      const wsUrl = api.getRomonTerminalWebSocketUrl(deviceId, peer.address)
      const token = api.getWebSocketToken()
      const protocols = token ? ["access_token", token] : undefined
      const ws = new WebSocket(wsUrl, protocols)
      wsRef.current = ws

      ws.onopen = () => {
        const authPayload: Record<string, unknown> = { type: "romon_auth" }
        if (selectedCredentialId) {
          authPayload.credential_id = selectedCredentialId
        } else {
          authPayload.user = termUsername
          authPayload.password = termPassword
        }
        ws.send(JSON.stringify(authPayload))
      }
      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data)
          switch (message.type) {
            case "output": {
              const decoded = atob(message.data)
              if (xtermRef.current) xtermRef.current.write(decoded)
              break
            }
            case "status":
              if (message.connected) setTerminalState(prev => ({ ...prev, phase: "connected", error: null, progressMessage: null }))
              break
            case "progress":
              setTerminalState(prev => prev.phase === "connecting" ? { ...prev, progressMessage: message.message } : prev)
              break
            case "error":
              setTerminalState(prev => ({ ...prev, phase: "error", error: message.message, progressMessage: null }))
              break
            case "pong": break
          }
        } catch { /* ignore */ }
      }
      ws.onerror = () => { setTerminalState(prev => ({ ...prev, phase: "error", error: "WebSocket connection failed" })) }
      ws.onclose = (event) => {
        if (xtermRef.current) xtermRef.current.write("\r\n\x1b[38;5;245m[Session ended]\x1b[0m\r\n")
        setTerminalState(prev => {
          if (prev.phase === "connecting") return { ...prev, phase: "error", error: event.reason || "Connection closed" }
          if (prev.phase === "connected") return { ...prev, phase: "disconnected" }
          return prev
        })
      }
      term.onData((data: string) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: "input", data: btoa(data) }))
      })
      const handleResize = () => {
        if (fitAddonRef.current && xtermRef.current) {
          try {
            fitAddonRef.current.fit()
            const { cols, rows } = xtermRef.current
            if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: "resize", cols, rows }))
          } catch { /* ignore */ }
        }
      }
      window.addEventListener("resize", handleResize)
      setTimeout(handleResize, 200)
      resizeCleanupRef.current = () => window.removeEventListener("resize", handleResize)
    } catch (err) {
      setTerminalState(prev => ({ ...prev, phase: "error", error: err instanceof Error ? err.message : "Failed to initialize terminal" }))
    } finally {
      isConnectingRef.current = false
    }
  }, [terminalState.peer, termPassword, termUsername, selectedCredentialId, deviceId, isDark])

  // Cleanup terminal on unmount
  useEffect(() => {
    return () => {
      cleanupTerminal()
    }
  }, [cleanupTerminal])

  // Heartbeat for terminal WebSocket
  useEffect(() => {
    if (!terminalState.open) return
    const interval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: "ping" }))
    }, 30000)
    return () => clearInterval(interval)
  }, [terminalState.open])

  // Refit terminal on fullscreen toggle
  useEffect(() => {
    if (fitAddonRef.current && (terminalState.phase === "connected" || terminalState.phase === "disconnected")) {
      setTimeout(() => {
        try {
          fitAddonRef.current?.fit()
          if (wsRef.current?.readyState === WebSocket.OPEN && xtermRef.current) {
            const { cols, rows } = xtermRef.current
            wsRef.current.send(JSON.stringify({ type: "resize", cols, rows }))
          }
        } catch { /* ignore */ }
      }, 100)
    }
  }, [isTermFullscreen, terminalState.phase])

  // Stats
  const activePeers = peers.filter(p => p.is_active).length

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  if (error && peers.length === 0) {
    return <SectionError error={error} onRetry={() => fetchPeers(true)} />
  }

  function SortHeader({ label, sortId, className }: { label: string; sortId: SortKey; className?: string }) {
    const active = sortKey === sortId
    return (
      <button
        onClick={() => handleSort(sortId)}
        className={`inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors ${className || ""}`}
      >
        {label}
        {active ? (
          sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />
        ) : (
          <ArrowUpDown className="h-3 w-3 opacity-40" />
        )}
      </button>
    )
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
            RoMON Peers
          </h2>
          {peers.length > 0 && (
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>{peers.length} total</span>
              <span className="text-green-600 dark:text-green-400">{activePeers} active</span>
              {searchQuery && (
                <span className="text-foreground">{filteredAndSorted.length} matched</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative max-w-[200px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter peers..."
              className="w-full pl-8 pr-8 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {discoveredAt && (
            <span className="text-xs text-muted-foreground whitespace-nowrap hidden sm:inline">
              {timeAgo(discoveredAt)}
            </span>
          )}
          <Button variant="outline" size="sm" onClick={handleDiscover} disabled={discovering}>
            {discovering ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
            Discover
          </Button>
        </div>
      </div>

      {/* Error banner */}
      {error && peers.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
          <span className="text-sm text-red-500">{error}</span>
        </div>
      )}

      {/* Empty state */}
      {filteredAndSorted.length === 0 && !searchQuery ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          <div className="flex flex-col items-center gap-4">
            <Waypoints className="h-10 w-10 text-muted-foreground" />
            <p>No RoMON peers discovered.</p>
            <Button variant="outline" size="sm" onClick={handleDiscover} disabled={discovering}>
              {discovering ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}
              Discover Now
            </Button>
          </div>
        </div>
      ) : filteredAndSorted.length === 0 && searchQuery ? (
        <div className="bg-card rounded-lg p-6 text-center text-muted-foreground text-sm">
          No peers match &quot;{searchQuery}&quot;
        </div>
      ) : (
        /* Table */
        <div className="bg-card rounded-lg border border-border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="w-8 px-3 py-2.5" />
                  <th className="px-3 py-2.5 text-left"><SortHeader label="Status" sortId="is_active" /></th>
                  <th className="px-3 py-2.5 text-left"><SortHeader label="Identity" sortId="identity" /></th>
                  <th className="px-3 py-2.5 text-left"><SortHeader label="MAC Address" sortId="address" /></th>
                  <th className="px-3 py-2.5 text-left"><SortHeader label="Hops" sortId="hops" /></th>
                  <th className="px-3 py-2.5 text-left"><SortHeader label="Cost" sortId="cost" /></th>
                  <th className="px-3 py-2.5 text-left"><SortHeader label="Version" sortId="version" /></th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">L2MTU</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">Board</th>
                  <th className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground">Uptime</th>
                  <th className="px-3 py-2.5 text-right text-xs font-medium text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredAndSorted.map((peer) => {
                  const expanded = expandedRows.has(peer.id)
                  const pathHops = peer.path ? peer.path.split(",").filter(Boolean) : []
                  return (
                    <Fragment key={peer.id}>
                      <tr
                        className="hover:bg-muted/20 transition-colors cursor-pointer"
                        onClick={() => toggleRow(peer.id)}
                      >
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {pathHops.length > 0 ? (
                            expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />
                          ) : <span className="w-4" />}
                        </td>
                        <td className="px-3 py-2.5">
                          {peer.is_active ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
                              <span className="h-2 w-2 rounded-full bg-green-500" />
                              Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span className="h-2 w-2 rounded-full bg-muted-foreground/30" />
                              Inactive
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">
                              {peer.identity || "Unknown"}
                            </span>
                            {peer.linked_device_id != null && (
                              <NextLink
                                href={`/devices/${peer.linked_device_id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="text-blue-500 hover:text-blue-400"
                                title={`Managed: ${peer.linked_device_name || `#${peer.linked_device_id}`}`}
                              >
                                <LinkIcon className="h-3.5 w-3.5" />
                              </NextLink>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <CopyableMac mac={peer.address} />
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                          {peer.hops ?? "-"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                          {peer.cost ?? "-"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {peer.version || "-"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground tabular-nums">
                          {peer.l2mtu ?? "-"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground text-xs">
                          {peer.board || "-"}
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground text-xs">
                          {peer.uptime || "-"}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs"
                            onClick={(e) => { e.stopPropagation(); handleOpenTerminal(peer) }}
                          >
                            <TerminalIcon className="h-3.5 w-3.5 mr-1" />
                            SSH
                          </Button>
                        </td>
                      </tr>
                      {/* Expanded row — path detail */}
                      {expanded && pathHops.length > 0 && (
                        <tr className="bg-muted/10">
                          <td />
                          <td colSpan={10} className="px-3 py-3">
                            <div className="flex flex-col gap-2">
                              <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
                                RoMON Path ({pathHops.length} hop{pathHops.length !== 1 ? "s" : ""})
                              </span>
                              <div className="flex items-center gap-1 flex-wrap">
                                <span className="text-xs text-muted-foreground bg-muted/50 px-2 py-1 rounded">
                                  Gateway
                                </span>
                                {pathHops.map((hop, i) => (
                                  <div key={i} className="flex items-center gap-1">
                                    <span className="text-muted-foreground text-xs">→</span>
                                    <code className={`text-xs font-mono px-2 py-1 rounded ${
                                      i === pathHops.length - 1
                                        ? "bg-foreground/10 text-foreground font-medium"
                                        : "bg-muted/50 text-muted-foreground"
                                    }`}>
                                      {hop.trim()}
                                    </code>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Terminal Dialog */}
      <Dialog open={terminalState.open} onOpenChange={(open) => { if (!open) handleCloseTerminal() }}>
        <DialogContent
          className={cn(
            terminalState.phase === "auth"
              ? "sm:max-w-md"
              : cn(
                  "flex flex-col p-0 gap-0 overflow-hidden border-0",
                  isTermFullscreen
                    ? "sm:max-w-none w-[calc(100vw-2rem)] h-[calc(100vh-2rem)]"
                    : "sm:max-w-5xl h-[80vh]"
                )
          )}
          showCloseButton={terminalState.phase === "auth"}
        >
          {terminalState.phase === "auth" ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <TerminalIcon className="h-5 w-5" />
                  RoMON Terminal
                </DialogTitle>
                {terminalState.peer && (
                  <DialogDescription>
                    {terminalState.peer.identity || "Unknown Device"} &mdash;{" "}
                    <code className="text-xs bg-foreground/10 px-1 py-0.5 rounded font-mono">
                      {terminalState.peer.address}
                    </code>
                  </DialogDescription>
                )}
              </DialogHeader>
              <form onSubmit={(e) => { e.preventDefault(); handleTerminalConnect() }} className="space-y-4">
                {/* Credential selector */}
                {sshCredentials.length > 0 && (
                  <div className="space-y-2">
                    <Label>Credentials</Label>
                    <Select
                      value={selectedCredentialId?.toString() || "manual"}
                      onValueChange={(v) => {
                        if (v === "manual") {
                          setSelectedCredentialId(null)
                          setTermUsername("admin")
                          setTermPassword("")
                        } else {
                          const id = parseInt(v)
                          setSelectedCredentialId(id)
                          const cred = sshCredentials.find(c => c.id === id)
                          if (cred) setTermUsername(cred.username)
                          setTermPassword("")
                        }
                      }}
                    >
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue placeholder="Select credentials" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        <SelectItem value="manual">Enter manually</SelectItem>
                        {sshCredentials.map((cred) => (
                          <SelectItem key={cred.id} value={cred.id.toString()}>
                            {cred.name} ({cred.username})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Saved credential info */}
                {selectedCredentialId && (
                  <div className="p-3 bg-secondary/50 rounded-lg border border-border">
                    <p className="text-sm text-muted-foreground">
                      Using saved credentials: <span className="font-medium text-foreground">
                        {sshCredentials.find(c => c.id === selectedCredentialId)?.name}
                      </span>
                      <span className="text-xs ml-1">
                        ({sshCredentials.find(c => c.id === selectedCredentialId)?.username})
                      </span>
                    </p>
                  </div>
                )}

                {/* Manual entry */}
                {!selectedCredentialId && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="romon-username">Username</Label>
                      <Input id="romon-username" value={termUsername} onChange={(e) => setTermUsername(e.target.value)} placeholder="admin" autoComplete="username" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="romon-password">Password</Label>
                      <Input id="romon-password" type="password" value={termPassword} onChange={(e) => setTermPassword(e.target.value)} placeholder="Enter password" autoComplete="current-password" required />
                    </div>
                  </>
                )}

                {terminalState.error && (
                  <div className="flex items-center gap-2 text-sm text-red-500">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    {terminalState.error}
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={!selectedCredentialId && !termPassword}>
                  <TerminalIcon className="h-4 w-4 mr-2" />
                  Connect
                </Button>
              </form>
            </>
          ) : (
            <>
              {/* Title bar */}
              <div className={cn(
                "flex items-center justify-between px-4 py-2.5 border-b shrink-0",
                isDark ? "bg-[#1a1a1a] border-neutral-800" : "bg-[#e8e8e8] border-neutral-300"
              )}>
                <Status
                  status={
                    terminalState.phase === "connected" ? "online" :
                    terminalState.phase === "connecting" ? "busy" :
                    terminalState.phase === "disconnected" ? "unknown" :
                    "offline"
                  }
                  size="sm"
                  pulse={terminalState.phase === "connecting"}
                  label={
                    terminalState.phase === "connecting" ? "Connecting..." :
                    terminalState.phase === "connected" ? "Connected" :
                    terminalState.phase === "disconnected" ? "Disconnected" :
                    "Error"
                  }
                />

                {/* Peer info */}
                <div className="flex items-center gap-2">
                  <span className={cn("text-sm font-medium", isDark ? "text-neutral-300" : "text-neutral-600")}>
                    {terminalState.peer?.identity || "Unknown"}
                  </span>
                  <code className={cn("text-xs font-mono px-1.5 py-0.5 rounded", isDark ? "bg-neutral-800 text-neutral-400" : "bg-neutral-200 text-neutral-500")}>
                    {terminalState.peer?.address}
                  </code>
                  {terminalState.peer?.hops != null && (
                    <span className={cn("text-xs", isDark ? "text-neutral-500" : "text-neutral-400")}>
                      {terminalState.peer.hops} hop{terminalState.peer.hops !== 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleTerminalCopy}
                    className={cn("h-7 w-7", isDark ? "text-neutral-400 hover:text-neutral-300 hover:bg-neutral-800" : "text-neutral-500 hover:text-neutral-700 hover:bg-neutral-200")}
                    title="Copy selection"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                  {(terminalState.phase === "disconnected" || terminalState.phase === "error") && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={handleTerminalReconnect}
                      className={cn("h-7 px-2 text-xs gap-1", isDark ? "text-neutral-400 hover:text-neutral-300 hover:bg-neutral-800" : "text-neutral-500 hover:text-neutral-700 hover:bg-neutral-200")}
                    >
                      <RefreshCw className="h-3 w-3" />
                      Reconnect
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setIsTermFullscreen(f => !f)}
                    className={cn("h-7 w-7", isDark ? "text-neutral-400 hover:text-neutral-300 hover:bg-neutral-800" : "text-neutral-500 hover:text-neutral-700 hover:bg-neutral-200")}
                    title={isTermFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  >
                    {isTermFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleCloseTerminal}
                    className={cn("h-7 w-7", isDark ? "text-neutral-400 hover:text-neutral-300 hover:bg-neutral-800" : "text-neutral-500 hover:text-neutral-700 hover:bg-neutral-200")}
                    title="Close"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>

              {/* Error banner */}
              {terminalState.error && (
                <div className="px-4 py-2 bg-destructive/10 border-b border-destructive/20 flex items-center gap-2 shrink-0">
                  <AlertCircle className="h-4 w-4 text-destructive" />
                  <span className="text-sm text-destructive">{terminalState.error}</span>
                </div>
              )}

              {/* Terminal container */}
              <div className={cn("relative flex-1 min-h-0", isDark ? "bg-[#0c0c0c]" : "bg-[#fafafa]")}>
                {terminalState.phase === "connecting" && (
                  <div className={cn("absolute inset-0 flex items-center justify-center z-10", isDark ? "bg-[#0c0c0c]" : "bg-[#fafafa]")}>
                    <div className="flex flex-col items-center gap-4">
                      <div className="relative">
                        <div className={cn("w-12 h-12 rounded-full border-2", isDark ? "border-neutral-700" : "border-neutral-300")} />
                        <div className="absolute inset-0 w-12 h-12 rounded-full border-2 border-transparent border-t-foreground animate-spin" />
                      </div>
                      <div className="flex flex-col items-center gap-1">
                        <span className={cn("text-sm", isDark ? "text-neutral-400" : "text-neutral-600")}>
                          {terminalState.progressMessage || "Connecting via RoMON..."}
                        </span>
                        <span className={cn("text-xs", isDark ? "text-neutral-500" : "text-neutral-400")}>
                          {terminalState.peer?.identity || terminalState.peer?.address}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
                <div ref={terminalRef} className="absolute inset-0 m-2 overflow-hidden" />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

