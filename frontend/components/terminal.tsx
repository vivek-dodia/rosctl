"use client"

import { useEffect, useRef, useState, useCallback } from "react"
import { api } from "@/lib/api"
import { Loader2, AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

interface TerminalProps {
  deviceId: number
  className?: string
}

export function Terminal({ deviceId, className }: TerminalProps) {
  const terminalRef = useRef<HTMLDivElement>(null)
  const xtermRef = useRef<any>(null)
  const fitAddonRef = useRef<any>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const isConnectingRef = useRef(false)
  const hasConnectedOnceRef = useRef(false)
  const isMountedRef = useRef(true)

  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected" | "error">("disconnected")
  const [error, setError] = useState<string | null>(null)
  const [hasConnectedOnce, setHasConnectedOnce] = useState(false)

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

      // Create new terminal
      const term = new XTerm({
        cursorBlink: true,
        cursorStyle: "block",
        fontSize: 14,
        fontFamily: "'JetBrains Mono', 'Fira Code', 'SF Mono', Consolas, monospace",
        theme: {
          background: "#0a0a0a",
          foreground: "#e5e5e5",
          cursor: "#4ADE80",
          cursorAccent: "#0a0a0a",
          selectionBackground: "#4ADE8040",
          black: "#000000",
          red: "#EF4444",
          green: "#4ADE80",
          yellow: "#F59E0B",
          blue: "#00B4E6",
          magenta: "#A855F7",
          cyan: "#06B6D4",
          white: "#E5E5E5",
          brightBlack: "#525252",
          brightRed: "#FCA5A5",
          brightGreen: "#86EFAC",
          brightYellow: "#FCD34D",
          brightBlue: "#7DD3FC",
          brightMagenta: "#D8B4FE",
          brightCyan: "#67E8F9",
          brightWhite: "#FFFFFF",
        },
        allowProposedApi: true,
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
            xtermRef.current.write("\r\n\x1b[33m[Session ended. Click Reconnect to start a new session.]\x1b[0m\r\n")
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
  }, [deviceId])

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

  return (
    <div className={`flex flex-col bg-[#0a0a0a] rounded-2xl overflow-hidden ${className || ""}`}>
      {/* Terminal header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-neutral-800">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              status === "connected"
                ? "bg-green-500"
                : status === "connecting"
                ? "bg-yellow-500 animate-pulse"
                : "bg-red-500"
            }`}
          />
          <span className="text-xs text-neutral-400 font-mono">
            SSH Terminal -{" "}
            {status === "connecting"
              ? "Connecting..."
              : status === "connected"
              ? "Connected"
              : status === "error"
              ? "Error"
              : "Disconnected"}
          </span>
        </div>
        {(status === "disconnected" || status === "error") && hasConnectedOnce && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReconnect}
            className="h-7 px-2 text-xs text-neutral-400 hover:text-white"
          >
            <RefreshCw className="h-3 w-3 mr-1" />
            Reconnect
          </Button>
        )}
      </div>

      {/* Error message */}
      {error && (
        <div className="px-4 py-2 bg-red-500/10 border-b border-red-500/20 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 text-red-500" />
          <span className="text-sm text-red-500">{error}</span>
        </div>
      )}

      {/* Terminal container */}
      <div className="relative flex-1 min-h-[500px]">
        {status === "connecting" && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0a0a0a] z-10">
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin text-[#00B4E6]" />
              <span className="text-sm text-neutral-400">Connecting to SSH...</span>
            </div>
          </div>
        )}
        <div
          ref={terminalRef}
          className="w-full h-full p-2"
          style={{ minHeight: "500px" }}
        />
      </div>
    </div>
  )
}
