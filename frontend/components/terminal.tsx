"use client"

import { useEffect, useRef, useState, useCallback } from "react"
import { useTheme } from "next-themes"
import { api } from "@/lib/api"
import { Loader2, AlertCircle, RefreshCw, Maximize2, Minimize2, Copy, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface TerminalProps {
  deviceId: number
  deviceName?: string
  className?: string
  onClose?: () => void
}

// Terminal themes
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

export function Terminal({ deviceId, deviceName, className, onClose }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null)
  const xtermRef = useRef<any>(null)
  const fitAddonRef = useRef<any>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const isConnectingRef = useRef(false)
  const hasConnectedOnceRef = useRef(false)
  const isMountedRef = useRef(true)

  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme === "dark"

  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "error">("disconnected")
  const [error, setError] = useState<string | null>(null)
  const [hasConnectedOnce, setHasConnectedOnce] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const connect = useCallback(async (isManualReconnect = false) => {
    // Prevent multiple simultaneous connections
    if (isConnectingRef.current) return
    if (!terminalRef.current) return
    if (!isMountedRef.current) return

    isConnectingRef.current = true
    hasConnectedOnceRef.current = true
    setHasConnectedOnce(true)
    setStatus("connecting")
    setError(null)

    try {
      // Dynamic imports for xterm (client-side only)
      const { Terminal: XTerm } = await import("@xterm/xterm")
      const { FitAddon } = await import("@xterm/addon-fit")
      const { WebLinksAddon } = await import("@xterm/addon-web-links")

      // Import xterm CSS
      await import("@xterm/xterm/css/xterm.css")

      // Clean up existing terminal
      if (xtermRef.current) {
        try {
          xtermRef.current.dispose()
        } catch (e) {
          // Ignore disposal errors
        }
        xtermRef.current = null
      }
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }

      // Ensure container is ready
      if (!terminalRef.current) {
        isConnectingRef.current = false
        return
      }

      // Clear the container
      terminalRef.current.innerHTML = ""

      // Create new terminal with theme-aware colors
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
        scrollback: 10000,
        tabStopWidth: 4,
      })

      const fitAddon = new FitAddon()
      const webLinksAddon = new WebLinksAddon()

      term.loadAddon(fitAddon)
      term.loadAddon(webLinksAddon)

      // Open terminal
      term.open(terminalRef.current)

      xtermRef.current = term
      fitAddonRef.current = fitAddon

      // Fit after terminal is opened
      requestAnimationFrame(() => {
        try {
          fitAddon.fit()
        } catch (e) {
          // Ignore fit errors during initialization
        }
      })

      // Connect WebSocket - force reload token first
      api.reloadToken()
      const wsUrl = api.getTerminalWebSocketUrl(deviceId)

      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        console.log("WebSocket connected")
      }

      ws.onmessage = (event) => {
        try {
          const message = JSON.parse(event.data)

          switch (message.type) {
            case "output":
              // Decode base64 and write to terminal
              const decoded = atob(message.data)
              if (xtermRef.current) {
                xtermRef.current.write(decoded)
              }
              break

            case "status":
              if (message.connected) {
                setStatus("connected")
                setError(null)
              } else {
                setStatus("disconnected")
              }
              break

            case "error":
              setError(message.message)
              setStatus("error")
              break

            case "pong":
              // Heartbeat response
              break
          }
        } catch (e) {
          console.error("Failed to parse WebSocket message:", e)
        }
      }

      ws.onerror = () => {
        setError("WebSocket connection failed - check if backend is running")
        setStatus("error")
      }

      ws.onclose = (event) => {
        console.log("WebSocket closed:", event.code, event.reason)
        if (isMountedRef.current) {
          setStatus("disconnected")
          // Write a message to the terminal
          if (xtermRef.current) {
            xtermRef.current.write("\r\n\x1b[38;5;245m[Session ended. Click Reconnect to start a new session.]\x1b[0m\r\n")
          }
        }
      }

      // Handle terminal input
      term.onData((data: string) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({
            type: "input",
            data: btoa(data), // base64 encode
          }))
        }
      })

      // Handle terminal resize
      const handleResize = () => {
        if (fitAddonRef.current && xtermRef.current) {
          try {
            fitAddonRef.current.fit()
            const { cols, rows } = xtermRef.current
            if (wsRef.current?.readyState === WebSocket.OPEN) {
              wsRef.current.send(JSON.stringify({
                type: "resize",
                cols,
                rows,
              }))
            }
          } catch (e) {
            // Ignore resize errors
          }
        }
      }

      // Fit on window resize
      window.addEventListener("resize", handleResize)

      // Initial fit after a short delay
      setTimeout(handleResize, 200)

      isConnectingRef.current = false

      // Cleanup function
      return () => {
        window.removeEventListener("resize", handleResize)
      }
    } catch (e) {
      console.error("Terminal initialization error:", e)
      setError("Failed to initialize terminal")
      setStatus("error")
      isConnectingRef.current = false
    }
  }, [deviceId, isDark])

  // Connect on mount - only once
  useEffect(() => {
    isMountedRef.current = true
    hasConnectedOnceRef.current = false // Reset on mount
    let cleanup: (() => void) | undefined

    const init = async () => {
      // Small delay to ensure DOM is ready
      await new Promise(resolve => setTimeout(resolve, 100))
      if (isMountedRef.current && !hasConnectedOnceRef.current) {
        const result = await connect()
        if (typeof result === "function") {
          cleanup = result
        }
      }
    }

    init()

    return () => {
      isMountedRef.current = false
      cleanup?.()
      if (wsRef.current) {
        wsRef.current.close()
        wsRef.current = null
      }
      if (xtermRef.current) {
        try {
          xtermRef.current.dispose()
        } catch (e) {
          // Ignore
        }
        xtermRef.current = null
      }
      isConnectingRef.current = false
    }
  }, [connect])

  // Refit on fullscreen change
  useEffect(() => {
    if (fitAddonRef.current) {
      setTimeout(() => {
        try {
          fitAddonRef.current.fit()
          if (wsRef.current?.readyState === WebSocket.OPEN && xtermRef.current) {
            const { cols, rows } = xtermRef.current
            wsRef.current.send(JSON.stringify({ type: "resize", cols, rows }))
          }
        } catch (e) {
          // Ignore
        }
      }, 100)
    }
  }, [isFullscreen])

  // Heartbeat to keep connection alive
  useEffect(() => {
    const interval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }))
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  const handleReconnect = () => {
    connect()
  }

  const handleCopy = () => {
    if (xtermRef.current) {
      const selection = xtermRef.current.getSelection()
      if (selection) {
        navigator.clipboard.writeText(selection)
      }
    }
  }

  const toggleFullscreen = () => {
    setIsFullscreen(!isFullscreen)
  }

  // Theme-aware colors
  const bgMain = isDark ? "bg-[#0c0c0c]" : "bg-[#fafafa]"
  const bgTitleBar = isDark ? "bg-[#1a1a1a]" : "bg-[#e8e8e8]"
  const borderColor = isDark ? "border-neutral-800" : "border-neutral-300"
  const textMuted = isDark ? "text-neutral-500" : "text-neutral-500"
  const textSubtle = isDark ? "text-neutral-600" : "text-neutral-400"
  const hoverBg = isDark ? "hover:bg-neutral-800" : "hover:bg-neutral-200"

  return (
    <div
      className={cn(
        "flex flex-col rounded-lg overflow-hidden border shadow-2xl",
        bgMain,
        borderColor,
        isFullscreen && "fixed inset-4 z-50",
        className
      )}
    >
      {/* macOS-style title bar */}
      <div className={cn("flex items-center justify-between px-4 py-3 border-b", bgTitleBar, borderColor)}>
        {/* Traffic light controls */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            {onClose ? (
              <button
                onClick={onClose}
                className="w-3 h-3 rounded-full bg-[#ff5f57] hover:bg-[#ff5f57]/80 transition-colors flex items-center justify-center group"
              >
                <X className="w-2 h-2 text-[#990000] opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            ) : (
              <div className="w-3 h-3 rounded-full bg-[#ff5f57]" />
            )}
            <div className="w-3 h-3 rounded-full bg-[#febc2e]" />
            <button
              onClick={toggleFullscreen}
              className="w-3 h-3 rounded-full bg-[#28c840] hover:bg-[#28c840]/80 transition-colors flex items-center justify-center group"
            >
              {isFullscreen ? (
                <Minimize2 className="w-2 h-2 text-[#006600] opacity-0 group-hover:opacity-100 transition-opacity" />
              ) : (
                <Maximize2 className="w-2 h-2 text-[#006600] opacity-0 group-hover:opacity-100 transition-opacity" />
              )}
            </button>
          </div>

          {/* Status indicator */}
          <div className="flex items-center gap-2 ml-4">
            <div
              className={cn(
                "w-2 h-2 rounded-full",
                status === "connected" && "bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.6)]",
                status === "connecting" && "bg-yellow-500 animate-pulse",
                status === "disconnected" && "bg-neutral-500",
                status === "error" && "bg-red-500"
              )}
            />
            <span className={cn("text-xs font-mono", textMuted)}>
              {status === "connecting"
                ? "Connecting..."
                : status === "connected"
                ? "Connected"
                : status === "error"
                ? "Error"
                : "Disconnected"}
            </span>
          </div>
        </div>

        {/* Title */}
        <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-2">
          <span className={cn("text-sm font-medium", isDark ? "text-neutral-400" : "text-neutral-600")}>
            {deviceName || `Device ${deviceId}`}
          </span>
          <span className={cn("text-xs", textSubtle)}>— SSH</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={handleCopy}
            className={cn("h-7 w-7", textMuted, isDark ? "hover:text-neutral-300" : "hover:text-neutral-700", hoverBg)}
            title="Copy selection"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          {(status === "disconnected" || status === "error") && hasConnectedOnce && (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleReconnect}
              className={cn("h-7 px-2 text-xs gap-1", textMuted, isDark ? "hover:text-neutral-300" : "hover:text-neutral-700", hoverBg)}
            >
              <RefreshCw className="h-3 w-3" />
              Reconnect
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleFullscreen}
            className={cn("h-7 w-7", textMuted, isDark ? "hover:text-neutral-300" : "hover:text-neutral-700", hoverBg)}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/20 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-400" />
          <span className="text-sm text-red-400">{error}</span>
        </div>
      )}

      {/* Terminal container */}
      <div className={cn("relative flex-1", isFullscreen ? "min-h-0" : "min-h-[500px]", isDark ? "terminal-container-dark" : "terminal-container-light")}>
        {status === "connecting" && (
          <div className={cn("absolute inset-0 flex items-center justify-center z-10", bgMain)}>
            <div className="flex flex-col items-center gap-4">
              <div className="relative">
                <div className={cn("w-12 h-12 rounded-full border-2", isDark ? "border-neutral-700" : "border-neutral-300")} />
                <div className="absolute inset-0 w-12 h-12 rounded-full border-2 border-transparent border-t-green-500 animate-spin" />
              </div>
              <div className="flex flex-col items-center gap-1">
                <span className={cn("text-sm", isDark ? "text-neutral-400" : "text-neutral-600")}>Establishing SSH connection...</span>
                <span className={cn("text-xs", textSubtle)}>
                  {deviceName || `Device ${deviceId}`}
                </span>
              </div>
            </div>
          </div>
        )}
        <div
          ref={terminalRef}
          className={cn(
            "w-full h-full p-3",
            isFullscreen ? "min-h-0" : "min-h-[500px]"
          )}
          style={{ minHeight: isFullscreen ? undefined : "500px" }}
        />
      </div>

      {/* Status bar */}
      <div className={cn("flex items-center justify-between px-4 py-1.5 border-t", bgTitleBar, borderColor)}>
        <div className="flex items-center gap-4">
          <span className={cn("text-[10px] font-mono uppercase tracking-wider", textSubtle)}>
            SSH Terminal
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className={cn("text-[10px] font-mono", textSubtle)}>
            UTF-8
          </span>
          <span className={cn("text-[10px] font-mono", textSubtle)}>
            xterm-256color
          </span>
        </div>
      </div>
    </div>
  )
}
