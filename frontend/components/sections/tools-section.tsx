"use client"

import { useState, useEffect, useRef } from "react"
import { Loader2, Play, Square, Radar, Route, X, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api } from "@/lib/api"

interface PingResult {
  seq?: string
  host?: string
  size?: string
  ttl?: string
  time?: string
  status?: string
  sent?: string
  received?: string
  "packet-loss"?: string
  "min-rtt"?: string
  "avg-rtt"?: string
  "max-rtt"?: string
}

interface TracerouteHop {
  address?: string
  loss?: string
  sent?: string
  last?: string
  avg?: string
  best?: string
  worst?: string
  "std-dev"?: string
  status?: string
}

interface InterfaceData {
  name?: string
  type?: string
}

interface ToolsSectionProps {
  deviceId: number
  refreshKey?: number
}

type ToolType = "ping" | "traceroute"

export function ToolsSection({ deviceId }: ToolsSectionProps) {
  const [activeTool, setActiveTool] = useState<ToolType>("ping")
  const [host, setHost] = useState("")
  const [count, setCount] = useState("4")
  const [size, setSize] = useState("64")
  const [srcInterface, setSrcInterface] = useState("auto")
  const [interfaces, setInterfaces] = useState<InterfaceData[]>([])

  const [running, setRunning] = useState(false)
  const [results, setResults] = useState<PingResult[]>([])
  const [tracerouteResults, setTracerouteResults] = useState<TracerouteHop[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loadingInterfaces, setLoadingInterfaces] = useState(true)

  const resultsRef = useRef<HTMLDivElement>(null)

  // Fetch interfaces on mount
  useEffect(() => {
    const fetchInterfaces = async () => {
      try {
        const result = await api.executeCommand(deviceId, "/interface/print")
        if (result.success && result.data) {
          setInterfaces(result.data as InterfaceData[])
        }
      } catch (err) {
        console.error("Failed to fetch interfaces:", err)
      } finally {
        setLoadingInterfaces(false)
      }
    }
    fetchInterfaces()
  }, [deviceId])

  // Auto-scroll results
  useEffect(() => {
    if (resultsRef.current) {
      resultsRef.current.scrollTop = resultsRef.current.scrollHeight
    }
  }, [results, tracerouteResults])

  const runPing = async () => {
    if (!host.trim()) {
      setError("Please enter a host address")
      return
    }

    setRunning(true)
    setError(null)
    setResults([])

    try {
      // Build ping command
      let command = `/ping address=${host} count=${count} size=${size}`
      if (srcInterface && srcInterface !== "auto") {
        command += ` interface=${srcInterface}`
      }

      // Use terminalExecute for tool commands (not standard resources)
      const result = await api.terminalExecute(deviceId, command)

      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data : [result.data]
        setResults(data as PingResult[])
      } else {
        setError(result.error || "Ping failed")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ping failed")
    } finally {
      setRunning(false)
    }
  }

  const runTraceroute = async () => {
    if (!host.trim()) {
      setError("Please enter a host address")
      return
    }

    setRunning(true)
    setError(null)
    setTracerouteResults([])

    try {
      // Build traceroute command
      let command = `/tool/traceroute address=${host} count=1`
      if (srcInterface && srcInterface !== "auto") {
        command += ` interface=${srcInterface}`
      }

      // Use terminalExecute for tool commands (not standard resources)
      const result = await api.terminalExecute(deviceId, command)

      if (result.success && result.data) {
        const data = Array.isArray(result.data) ? result.data : [result.data]
        setTracerouteResults(data as TracerouteHop[])
      } else {
        setError(result.error || "Traceroute failed")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Traceroute failed")
    } finally {
      setRunning(false)
    }
  }

  const handleRun = () => {
    if (activeTool === "ping") {
      runPing()
    } else {
      runTraceroute()
    }
  }

  const handleClear = () => {
    setResults([])
    setTracerouteResults([])
    setError(null)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !running && host.trim()) {
      handleRun()
    }
  }

  // Calculate ping statistics
  const pingStats = results.length > 0 ? {
    sent: results[results.length - 1]?.sent || String(results.length),
    received: results[results.length - 1]?.received || String(results.filter(r => r.time).length),
    loss: results[results.length - 1]?.["packet-loss"] || "0%",
    min: results[results.length - 1]?.["min-rtt"] || "-",
    avg: results[results.length - 1]?.["avg-rtt"] || "-",
    max: results[results.length - 1]?.["max-rtt"] || "-",
  } : null

  return (
    <div className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Network Diagnostics</h2>
      </div>

      {/* Tool Tabs */}
      <div className="flex items-center gap-1 p-1 bg-card rounded-xl w-fit">
        <button
          onClick={() => { setActiveTool("ping"); handleClear() }}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTool === "ping" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Radar className="h-4 w-4" />
          Ping
        </button>
        <button
          onClick={() => { setActiveTool("traceroute"); handleClear() }}
          className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
            activeTool === "traceroute" ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Route className="h-4 w-4" />
          Traceroute
        </button>
      </div>

      {/* Input Form */}
      <div className="bg-card rounded-lg p-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Host */}
          <div className="space-y-2 lg:col-span-2">
            <Label htmlFor="host" className="text-sm text-muted-foreground">
              Host / IP Address
            </Label>
            <Input
              id="host"
              type="text"
              value={host}
              onChange={(e) => setHost(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="8.8.8.8 or google.com"
              className="bg-secondary border-0"
              disabled={running}
            />
          </div>

          {/* Count (Ping only) */}
          {activeTool === "ping" && (
            <div className="space-y-2">
              <Label htmlFor="count" className="text-sm text-muted-foreground">
                Count
              </Label>
              <Select value={count} onValueChange={setCount} disabled={running}>
                <SelectTrigger className="bg-secondary border-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="4">4</SelectItem>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Packet Size (Ping only) */}
          {activeTool === "ping" && (
            <div className="space-y-2">
              <Label htmlFor="size" className="text-sm text-muted-foreground">
                Size (bytes)
              </Label>
              <Select value={size} onValueChange={setSize} disabled={running}>
                <SelectTrigger className="bg-secondary border-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="56">56</SelectItem>
                  <SelectItem value="64">64</SelectItem>
                  <SelectItem value="128">128</SelectItem>
                  <SelectItem value="512">512</SelectItem>
                  <SelectItem value="1024">1024</SelectItem>
                  <SelectItem value="1500">1500</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Source Interface */}
          <div className="space-y-2">
            <Label htmlFor="interface" className="text-sm text-muted-foreground">
              Source Interface
            </Label>
            <Select value={srcInterface} onValueChange={setSrcInterface} disabled={running || loadingInterfaces}>
              <SelectTrigger className="bg-secondary border-0">
                <SelectValue placeholder="Auto" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">Auto</SelectItem>
                {interfaces
                  .filter((iface) => iface.name)
                  .map((iface) => (
                    <SelectItem key={iface.name} value={iface.name!}>
                      {iface.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          {/* Spacer for traceroute */}
          {activeTool === "traceroute" && <div className="hidden lg:block lg:col-span-2" />}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 mt-4">
          <Button
            onClick={handleRun}
            disabled={running || !host.trim()}
            className="bg-foreground text-background hover:bg-foreground/90"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Running...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" />
                {activeTool === "ping" ? "Ping" : "Trace"}
              </>
            )}
          </Button>

          {(results.length > 0 || tracerouteResults.length > 0) && (
            <Button
              variant="outline"
              onClick={handleClear}
              disabled={running}
            >
              <X className="h-4 w-4 mr-2" />
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
          <p className="text-destructive text-sm">{error}</p>
        </div>
      )}

      {/* Ping Results */}
      {activeTool === "ping" && results.length > 0 && (
        <div className="space-y-4">
          {/* Statistics */}
          {pingStats && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Sent</div>
                <div className="text-lg font-semibold text-foreground">{pingStats.sent}</div>
              </div>
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Received</div>
                <div className="text-lg font-semibold text-foreground">{pingStats.received}</div>
              </div>
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Loss</div>
                <div className={`text-lg font-semibold ${pingStats.loss === "0%" ? "text-foreground" : "text-destructive"}`}>
                  {pingStats.loss}
                </div>
              </div>
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Min RTT</div>
                <div className="text-lg font-semibold text-foreground">{pingStats.min}</div>
              </div>
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Avg RTT</div>
                <div className="text-lg font-semibold text-foreground">{pingStats.avg}</div>
              </div>
              <div className="bg-card rounded-lg p-3">
                <div className="text-sm text-muted-foreground">Max RTT</div>
                <div className="text-lg font-semibold text-foreground">{pingStats.max}</div>
              </div>
            </div>
          )}

          {/* Results Table */}
          <div className="bg-card rounded-lg overflow-hidden">
            <div
              ref={resultsRef}
              className="overflow-x-auto max-h-80 overflow-y-auto"
            >
              <table className="w-full">
                <thead className="sticky top-0 bg-card">
                  <tr className="text-muted-foreground text-sm border-b border-border">
                    <th className="p-3 text-left font-medium">Seq</th>
                    <th className="p-3 text-left font-medium">Host</th>
                    <th className="p-3 text-left font-medium">Size</th>
                    <th className="p-3 text-left font-medium">TTL</th>
                    <th className="p-3 text-left font-medium">Time</th>
                    <th className="p-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {results.filter(r => r.seq).map((result, idx) => (
                    <tr
                      key={`ping-${idx}`}
                      className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                    >
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{result.seq}</span>
                      </td>
                      <td className="p-3">
                        <code className="text-sm text-foreground">{result.host || host}</code>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{result.size || size}</span>
                      </td>
                      <td className="p-3">
                        <span className="text-sm text-muted-foreground">{result.ttl || "-"}</span>
                      </td>
                      <td className="p-3">
                        <span className={`text-sm ${result.time ? "text-foreground" : "text-muted-foreground"}`}>
                          {result.time || "-"}
                        </span>
                      </td>
                      <td className="p-3">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                          result.time
                            ? "bg-secondary text-foreground"
                            : "bg-destructive/10 text-destructive"
                        }`}>
                          {result.time ? "OK" : result.status || "timeout"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Traceroute Results */}
      {activeTool === "traceroute" && tracerouteResults.length > 0 && (
        <div className="bg-card rounded-lg overflow-hidden">
          <div
            ref={resultsRef}
            className="overflow-x-auto max-h-96 overflow-y-auto"
          >
            <table className="w-full">
              <thead className="sticky top-0 bg-card">
                <tr className="text-muted-foreground text-sm border-b border-border">
                  <th className="p-3 text-left font-medium w-12">#</th>
                  <th className="p-3 text-left font-medium">Address</th>
                  <th className="p-3 text-left font-medium">Loss</th>
                  <th className="p-3 text-left font-medium">Last</th>
                  <th className="p-3 text-left font-medium">Avg</th>
                  <th className="p-3 text-left font-medium">Best</th>
                  <th className="p-3 text-left font-medium">Worst</th>
                </tr>
              </thead>
              <tbody>
                {tracerouteResults.map((hop, idx) => (
                  <tr
                    key={`hop-${idx}`}
                    className="border-b border-border last:border-0 hover:bg-secondary/50 transition-colors"
                  >
                    <td className="p-3">
                      <span className="text-sm text-muted-foreground">{idx + 1}</span>
                    </td>
                    <td className="p-3">
                      <code className={`text-sm ${hop.address ? "text-foreground" : "text-muted-foreground"}`}>
                        {hop.address || "* * *"}
                      </code>
                    </td>
                    <td className="p-3">
                      <span className={`text-sm ${hop.loss === "0%" || !hop.loss ? "text-muted-foreground" : "text-destructive"}`}>
                        {hop.loss || "0%"}
                      </span>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-foreground">{hop.last || "-"}</span>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-foreground">{hop.avg || "-"}</span>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-muted-foreground">{hop.best || "-"}</span>
                    </td>
                    <td className="p-3">
                      <span className="text-sm text-muted-foreground">{hop.worst || "-"}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Empty State */}
      {!running && results.length === 0 && tracerouteResults.length === 0 && !error && (
        <div className="bg-card rounded-lg p-8 text-center">
          {activeTool === "ping" ? (
            <>
              <Radar className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
              <p className="text-muted-foreground">Enter a host and click Ping to test connectivity</p>
              <p className="text-sm text-muted-foreground/70 mt-2">
                Supports IP addresses and hostnames
              </p>
            </>
          ) : (
            <>
              <Route className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
              <p className="text-muted-foreground">Enter a host and click Trace to discover the network path</p>
              <p className="text-sm text-muted-foreground/70 mt-2">
                Shows each hop between this device and the destination
              </p>
            </>
          )}
        </div>
      )}
    </div>
  )
}
