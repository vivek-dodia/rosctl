"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react"
import { api, InterfaceTrafficData } from "@/lib/api"
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog"

interface TrafficDataPoint {
  time: string
  rx: number
  tx: number
  rxFormatted: string
  txFormatted: string
}

interface InterfaceTrafficChartProps {
  deviceId: number
  interfaceName: string
  open: boolean
  onOpenChange: (open: boolean) => void
}

const chartConfig = {
  rx: {
    label: "Download (RX)",
    color: "hsl(142, 76%, 36%)", // Green
  },
  tx: {
    label: "Upload (TX)",
    color: "hsl(221, 83%, 53%)", // Blue
  },
} satisfies ChartConfig

// Format bits per second to human readable
function formatBitsPerSecond(bits: number): string {
  if (bits === 0) return "0 bps"
  if (bits < 1000) return `${bits.toFixed(0)} bps`
  if (bits < 1000000) return `${(bits / 1000).toFixed(1)} Kbps`
  if (bits < 1000000000) return `${(bits / 1000000).toFixed(2)} Mbps`
  return `${(bits / 1000000000).toFixed(2)} Gbps`
}

// Format for chart axis (shorter)
function formatAxisValue(bits: number): string {
  if (bits === 0) return "0"
  if (bits < 1000) return `${bits.toFixed(0)}`
  if (bits < 1000000) return `${(bits / 1000).toFixed(0)}K`
  if (bits < 1000000000) return `${(bits / 1000000).toFixed(1)}M`
  return `${(bits / 1000000000).toFixed(1)}G`
}

const MAX_DATA_POINTS = 60 // 1 minute of data at 1 second intervals

export function InterfaceTrafficChart({
  deviceId,
  interfaceName,
  open,
  onOpenChange,
}: InterfaceTrafficChartProps) {
  const [trafficData, setTrafficData] = useState<TrafficDataPoint[]>([])
  const [currentRxBps, setCurrentRxBps] = useState<number>(0)
  const [currentTxBps, setCurrentTxBps] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)
  const lastDataRef = useRef<{ rx: number; tx: number; time: number } | null>(null)

  const fetchTraffic = useCallback(async () => {
    try {
      const result = await api.getInterfaceTraffic(deviceId, interfaceName)
      if (result.success && result.data) {
        setError(null)
        const now = Date.now()

        // Calculate rate from difference in byte counters
        if (lastDataRef.current) {
          const timeDiffSec = (now - lastDataRef.current.time) / 1000
          if (timeDiffSec > 0) {
            const rxBytesDiff = result.data.rx_bytes - lastDataRef.current.rx
            const txBytesDiff = result.data.tx_bytes - lastDataRef.current.tx

            // Convert bytes/sec to bits/sec (multiply by 8)
            const rxBps = Math.max(0, (rxBytesDiff / timeDiffSec) * 8)
            const txBps = Math.max(0, (txBytesDiff / timeDiffSec) * 8)

            setCurrentRxBps(rxBps)
            setCurrentTxBps(txBps)

            // Add new data point
            const timeStr = new Date().toLocaleTimeString("en-US", {
              hour12: false,
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })

            setTrafficData((prev) => {
              const newPoint: TrafficDataPoint = {
                time: timeStr,
                rx: rxBps,
                tx: txBps,
                rxFormatted: formatBitsPerSecond(rxBps),
                txFormatted: formatBitsPerSecond(txBps),
              }
              const updated = [...prev, newPoint]
              // Keep only the last MAX_DATA_POINTS
              if (updated.length > MAX_DATA_POINTS) {
                return updated.slice(-MAX_DATA_POINTS)
              }
              return updated
            })
          }
        }

        // Store current values for next calculation
        lastDataRef.current = {
          rx: result.data.rx_bytes,
          tx: result.data.tx_bytes,
          time: now,
        }
      } else {
        setError(result.error || "Failed to fetch traffic data")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch traffic data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, interfaceName])

  useEffect(() => {
    if (!open) {
      // Clear data when dialog closes
      setTrafficData([])
      setCurrentRxBps(0)
      setCurrentTxBps(0)
      setLoading(true)
      setError(null)
      lastDataRef.current = null
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
      return
    }

    // Fetch immediately when opened
    fetchTraffic()

    // Poll every 1 second for real-time data
    intervalRef.current = setInterval(fetchTraffic, 1000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [open, fetchTraffic])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[700px]">
        <DialogHeader>
          <DialogTitle>Traffic Monitor: {interfaceName}</DialogTitle>
          <DialogDescription>
            Real-time bandwidth usage for this interface
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Current speed indicators */}
          <div className="grid grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <div className="p-2 bg-emerald-500/10 rounded-full">
                <ArrowDown className="h-4 w-4 text-emerald-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Download (RX)</p>
                <p className="text-lg font-semibold text-foreground">
                  {formatBitsPerSecond(currentRxBps)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 p-3 bg-secondary rounded-lg">
              <div className="p-2 bg-blue-500/10 rounded-full">
                <ArrowUp className="h-4 w-4 text-blue-500" />
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Upload (TX)</p>
                <p className="text-lg font-semibold text-foreground">
                  {formatBitsPerSecond(currentTxBps)}
                </p>
              </div>
            </div>
          </div>

          {/* Chart */}
          {loading && trafficData.length === 0 ? (
            <div className="flex items-center justify-center h-64">
              <Loader2 className="h-6 w-6 animate-spin text-foreground" />
            </div>
          ) : error ? (
            <div className="flex items-center justify-center h-64 bg-red-500/10 border border-red-500/20 rounded-lg">
              <p className="text-red-500">{error}</p>
            </div>
          ) : trafficData.length > 0 ? (
            <ChartContainer config={chartConfig} className="h-64 w-full">
              <AreaChart
                data={trafficData}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="fillRx" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="hsl(142, 76%, 36%)" stopOpacity={0.1} />
                  </linearGradient>
                  <linearGradient id="fillTx" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(221, 83%, 53%)" stopOpacity={0.8} />
                    <stop offset="95%" stopColor="hsl(221, 83%, 53%)" stopOpacity={0.1} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="time"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={32}
                  tick={{ fontSize: 11 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  tickFormatter={formatAxisValue}
                  tick={{ fontSize: 11 }}
                  width={50}
                />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      formatter={(value, name) => {
                        const formattedValue = formatBitsPerSecond(value as number)
                        return (
                          <span>
                            {name === "rx" ? "Download" : "Upload"}: {formattedValue}
                          </span>
                        )
                      }}
                    />
                  }
                />
                <Area
                  dataKey="rx"
                  type="monotone"
                  fill="url(#fillRx)"
                  stroke="hsl(142, 76%, 36%)"
                  strokeWidth={2}
                />
                <Area
                  dataKey="tx"
                  type="monotone"
                  fill="url(#fillTx)"
                  stroke="hsl(221, 83%, 53%)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ChartContainer>
          ) : (
            <div className="flex items-center justify-center h-64 text-muted-foreground">
              Collecting data...
            </div>
          )}

          {/* Legend */}
          <div className="flex items-center justify-center gap-6 text-sm">
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-emerald-500" />
              <span className="text-muted-foreground">Download (RX)</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-3 h-3 rounded-full bg-blue-500" />
              <span className="text-muted-foreground">Upload (TX)</span>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
