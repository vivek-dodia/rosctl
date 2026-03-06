"use client"

import { useState, useEffect, useCallback, useRef, useMemo } from "react"
import { Waypoints, Terminal as TerminalIcon, Search, RefreshCw, Loader2, X, AlertCircle } from "lucide-react"
import { useTheme } from "next-themes"
import { api, type RomonPeer } from "@/lib/api"
import Link from "next/link"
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
import { SectionError } from "@/components/section-error"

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
  phase: "auth" | "connecting" | "connected" | "error"
  error: string | null
}

export function RomonSection({ deviceId, refreshKey }: RomonSectionProps) {
  const [peers, setPeers] = useState<RomonPeer[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")
  const [discovering, setDiscovering] = useState(false)
  const [discoveredAt, setDiscoveredAt] = useState<string | null>(null)

  // Terminal dialog state
  const [terminalState, setTerminalState] = useState<TerminalDialogState>({
    open: false,
    peer: null,
    phase: "auth",
    error: null,
  })
  const [termUsername, setTermUsername] = useState("admin")
  const [termPassword, setTermPassword] = useState("")

  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"

  // Terminal refs
  const terminalRef = useRef<HTMLDivElement>(null)
  const xtermRef = useRef<InstanceType<typeof import("@xterm/xterm").Terminal> | null>(null)
  const fitAddonRef = useRef<InstanceType<typeof import("@xterm/addon-fit").FitAddon> | null>(null)
  const wsRef = useRef<WebSocket | null>(null)

  const filteredPeers = useMemo(() => peers.filter(peer => {
    if (!searchQuery) return true
    const query = searchQuery.toLowerCase()
    return (
      peer.identity?.toLowerCase().includes(query) ||
      peer.address.toLowerCase().includes(query) ||
      peer.board?.toLowerCase().includes(query) ||
      peer.version?.toLowerCase().includes(query)
    )
  }), [peers, searchQuery])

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

  // Fetch cached peers on mount
  useEffect(() => {
    fetchPeers(true)
  }, [fetchPeers])

  // Respond to refreshKey changes
  useEffect(() => {
    if (refreshKey && refreshKey > 0) {
      fetchPeers(false)
    }
  }, [refreshKey, fetchPeers])

  // Cleanup terminal on dialog close
  const cleanupTerminal = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }
    if (xtermRef.current) {
      try {
        xtermRef.current.dispose()
      } catch {
        // Ignore disposal errors
      }
      xtermRef.current = null
    }
    fitAddonRef.current = null
  }, [])

  const handleOpenTerminal = useCallback((peer: RomonPeer) => {
    setTermUsername("admin")
    setTermPassword("")
    setTerminalState({
      open: true,
      peer,
      phase: "auth",
      error: null,
    })
  }, [])

  const handleCloseTerminal = useCallback(() => {
    cleanupTerminal()
    setTerminalState({
      open: false,
      peer: null,
      phase: "auth",
      error: null,
    })
  }, [cleanupTerminal])

  const handleTerminalConnect = useCallback(async () => {
    if (!terminalState.peer || !termPassword) return

    const peer = terminalState.peer
    setTerminalState(prev => ({ ...prev, phase: "connecting", error: null }))

    try {
      const { Terminal: XTerm, FitAddon } = await getXtermModules()

      // Wait for the dialog content to render the terminal container
      await new Promise(resolve => setTimeout(resolve, 150))

      if (!terminalRef.current) {
        setTerminalState(prev => ({ ...prev, phase: "error", error: "Terminal container not ready" }))
        return
      }

      // Clear container
      terminalRef.current.innerHTML = ""

      const currentTheme = isDark ? darkTheme : lightTheme
      const term = new XTerm({
        cursorBlink: true,
        cursorStyle: "bar",
        fontSize: 13,
        fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', 'Monaco', 'Inconsolata', 'Roboto Mono', monospace",
        fontWeight: "400",
        letterSpacing: 0,
        lineHeight: 1.2,
        theme: currentTheme,
        allowProposedApi: true,
        scrollback: 5000,
        tabStopWidth: 4,
      })

      const fitAddon = new FitAddon()
      term.loadAddon(fitAddon)
      term.open(terminalRef.current)

      xtermRef.current = term
      fitAddonRef.current = fitAddon

      requestAnimationFrame(() => {
        try {
          fitAddon.fit()
        } catch {
          // Ignore fit errors during initialization
        }
      })

      // Connect WebSocket
      api.reloadToken()
      const wsUrl = api.getRomonTerminalWebSocketUrl(deviceId, peer.address)
      const token = api.getWebSocketToken()
      const protocols = token ? ["access_token", token] : undefined
      const ws = new WebSocket(wsUrl, protocols)
      wsRef.current = ws

      ws.onopen = () => {
        // Send RoMON auth message
        ws.send(JSON.stringify({
          type: "romon_auth",
          user: termUsername,
          password: termPassword,
        }))
      }

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data)

          switch (message.type) {
            case "output": {
              const decoded = atob(message.data)
              if (xtermRef.current) {
                xtermRef.current.write(decoded)
              }
              break
            }
            case "status":
              if (message.connected) {
                setTerminalState(prev => ({ ...prev, phase: "connected", error: null }))
              }
              break
            case "error":
              setTerminalState(prev => ({ ...prev, phase: "error", error: message.message }))
              break
            case "pong":
              break
          }
        } catch {
          // Ignore parse errors
        }
      }

      ws.onerror = () => {
        setTerminalState(prev => ({
          ...prev,
          phase: "error",
          error: "WebSocket connection failed",
        }))
      }

      ws.onclose = (event) => {
        if (xtermRef.current) {
          xtermRef.current.write(
            "\r\n\x1b[38;5;245m[Session ended. Close this dialog and reconnect.]\x1b[0m\r\n"
          )
        }
        setTerminalState(prev => {
          if (prev.phase === "connecting") {
            return { ...prev, phase: "error", error: event.reason || "Connection closed" }
          }
          return prev
        })
      }

      // Handle terminal input
      term.onData((data: string) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: "input",
            data: btoa(data),
          }))
        }
      })

      // Handle resize
      const handleResize = () => {
        if (fitAddonRef.current && xtermRef.current) {
          try {
            fitAddonRef.current.fit()
            const { cols, rows } = xtermRef.current
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({ type: "resize", cols, rows }))
            }
          } catch {
            // Ignore resize errors
          }
        }
      }

      window.addEventListener("resize", handleResize)
      setTimeout(handleResize, 200)

      // Set connected phase (optimistic — status message will confirm)
      setTerminalState(prev => ({
        ...prev,
        phase: prev.phase === "error" ? "error" : "connected",
      }))

      return () => {
        window.removeEventListener("resize", handleResize)
      }
    } catch (err) {
      setTerminalState(prev => ({
        ...prev,
        phase: "error",
        error: err instanceof Error ? err.message : "Failed to initialize terminal",
      }))
    }
  }, [terminalState.peer, termPassword, termUsername, deviceId, isDark])

  // Heartbeat for terminal WebSocket
  useEffect(() => {
    if (!terminalState.open) return

    const interval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }))
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [terminalState.open])

  // Loading state
  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 bg-card rounded-lg">
        <Loader2 className="h-6 w-6 animate-spin text-foreground" />
      </div>
    )
  }

  // Error state
  if (error && peers.length === 0) {
    return (
      <SectionError error={error} onRetry={() => fetchPeers(true)} />
    )
  }

  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <h2 className="text-lg font-semibold text-foreground whitespace-nowrap">
            RoMON Peers ({filteredPeers.length}{searchQuery && ` of ${peers.length}`})
          </h2>
          <div className="relative max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search..."
              className="w-full pl-9 pr-9 py-1.5 bg-secondary border-0 rounded-lg text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          {discoveredAt && (
            <span className="text-xs text-muted-foreground whitespace-nowrap">
              Last discovered {timeAgo(discoveredAt)}
            </span>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleDiscover}
            disabled={discovering}
          >
            {discovering ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            Discover
          </Button>
        </div>
      </div>

      {/* Error banner (non-fatal, when we already have peers) */}
      {error && peers.length > 0 && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-lg px-4 py-2 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
          <span className="text-sm text-red-500">{error}</span>
        </div>
      )}

      {/* Peer cards */}
      {filteredPeers.length === 0 ? (
        <div className="bg-card rounded-lg p-8 text-center text-muted-foreground">
          {searchQuery ? (
            `No peers match "${searchQuery}"`
          ) : (
            <div className="flex flex-col items-center gap-4">
              <Waypoints className="h-10 w-10 text-muted-foreground" />
              <p>No RoMON peers discovered.</p>
              <Button variant="outline" size="sm" onClick={handleDiscover} disabled={discovering}>
                {discovering ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 mr-2" />
                )}
                Discover Now
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredPeers.map((peer) => (
            <div key={peer.id} className="bg-card rounded-lg p-4 flex flex-col">
              {/* Card header */}
              <div className="flex items-start gap-3 mb-3">
                <div className="p-2 rounded-lg bg-foreground/10">
                  <Waypoints className="h-5 w-5 text-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-medium text-foreground truncate">
                    {peer.identity || "Unknown Device"}
                  </h3>
                  <p className="text-xs text-muted-foreground">{peer.board || "-"}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {peer.is_active && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/10 text-green-600 dark:text-green-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
                      Active
                    </span>
                  )}
                  {peer.linked_device_id != null && (
                    <Link
                      href={`/devices/${peer.linked_device_id}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 transition-colors"
                    >
                      Managed: {peer.linked_device_name || `#${peer.linked_device_id}`}
                    </Link>
                  )}
                </div>
              </div>

              {/* Key-value fields */}
              <div className="space-y-2 text-sm flex-1">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">MAC Address:</span>
                  <code className="text-foreground bg-foreground/10 px-1.5 py-0.5 rounded text-xs font-mono">
                    {peer.address}
                  </code>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Version:</span>
                  <span className="text-foreground">{peer.version || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Uptime:</span>
                  <span className="text-foreground">{peer.uptime || "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">L2MTU:</span>
                  <span className="text-foreground">{peer.l2mtu != null ? peer.l2mtu : "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Hops:</span>
                  <span className="text-foreground">{peer.hops != null ? peer.hops : "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Cost:</span>
                  <span className="text-foreground">{peer.cost != null ? peer.cost : "-"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Path:</span>
                  {peer.path ? (
                    <code className="text-foreground bg-foreground/10 px-1.5 py-0.5 rounded text-xs font-mono truncate max-w-[60%]">
                      {peer.path}
                    </code>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </div>
              </div>

              {/* Connect button */}
              <div className="mt-3 pt-3 border-t border-border">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => handleOpenTerminal(peer)}
                >
                  <TerminalIcon className="h-4 w-4 mr-2" />
                  Connect
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Terminal Dialog */}
      <Dialog
        open={terminalState.open}
        onOpenChange={(open) => {
          if (!open) handleCloseTerminal()
        }}
      >
        <DialogContent
          className={
            terminalState.phase === "auth"
              ? "sm:max-w-md"
              : "sm:max-w-4xl h-[80vh] flex flex-col"
          }
          showCloseButton={true}
        >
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

          {/* Auth form */}
          {terminalState.phase === "auth" && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleTerminalConnect()
              }}
              className="space-y-4"
            >
              <div className="space-y-2">
                <Label htmlFor="romon-username">Username</Label>
                <Input
                  id="romon-username"
                  value={termUsername}
                  onChange={(e) => setTermUsername(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="romon-password">Password</Label>
                <Input
                  id="romon-password"
                  type="password"
                  value={termPassword}
                  onChange={(e) => setTermPassword(e.target.value)}
                  placeholder="Enter password"
                  autoComplete="current-password"
                  required
                />
              </div>
              {terminalState.error && (
                <div className="flex items-center gap-2 text-sm text-red-500">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {terminalState.error}
                </div>
              )}
              <Button type="submit" className="w-full" disabled={!termPassword}>
                <TerminalIcon className="h-4 w-4 mr-2" />
                Connect
              </Button>
            </form>
          )}

          {/* Connecting state */}
          {terminalState.phase === "connecting" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-foreground mr-2" />
                <span className="text-sm text-muted-foreground">Connecting via RoMON...</span>
              </div>
              <div
                ref={terminalRef}
                className="flex-1 min-h-0 overflow-hidden rounded-md border border-border"
              />
            </div>
          )}

          {/* Connected terminal */}
          {terminalState.phase === "connected" && (
            <div className="flex-1 flex flex-col min-h-0">
              <div
                ref={terminalRef}
                className="flex-1 min-h-0 overflow-hidden rounded-md border border-border"
              />
            </div>
          )}

          {/* Error state within dialog */}
          {terminalState.phase === "error" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <AlertCircle className="h-10 w-10 text-red-500" />
              <p className="text-sm text-red-500 text-center">
                {terminalState.error || "Connection failed"}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  cleanupTerminal()
                  setTerminalState(prev => ({
                    ...prev,
                    phase: "auth",
                    error: null,
                  }))
                }}
              >
                <RefreshCw className="h-4 w-4 mr-2" />
                Try Again
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
