"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react"
import { api } from "@/lib/api"
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"

interface TrafficDataPoint {
  time: string
  rx: number
  tx: number
  rxFormatted: string
  txFormatted: string
}

interface InterfaceTrafficInlineProps {
  deviceId: number
  interfaceName: string
}

const chartConfig = {
  rx: {
    label: "Download (RX)",
    color: "hsl(0, 0%, 65%)",
  },
  tx: {
    label: "Upload (TX)",
    color: "hsl(0, 0%, 45%)",
  },
} satisfies ChartConfig

function formatBitsPerSecond(bits: number): string {
  if (bits === 0) return "0 bps"
  if (bits < 1000) return `${bits.toFixed(0)} bps`
  if (bits < 1000000) return `${(bits / 1000).toFixed(1)} Kbps`
  if (bits < 1000000000) return `${(bits / 1000000).toFixed(2)} Mbps`
  return `${(bits / 1000000000).toFixed(2)} Gbps`
}

function formatAxisValue(bits: number): string {
  if (bits === 0) return "0"
  if (bits < 1000) return `${bits.toFixed(0)}`
  if (bits < 1000000) return `${(bits / 1000).toFixed(0)}K`
  if (bits < 1000000000) return `${(bits / 1000000).toFixed(1)}M`
  return `${(bits / 1000000000).toFixed(1)}G`
}

const MAX_DATA_POINTS = 60

export function InterfaceTrafficInline({
  deviceId,
  interfaceName,
}: InterfaceTrafficInlineProps) {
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

        if (lastDataRef.current) {
          const timeDiffSec = (now - lastDataRef.current.time) / 1000
          if (timeDiffSec > 0) {
            const rxBytesDiff = result.data.rx_bytes - lastDataRef.current.rx
            const txBytesDiff = result.data.tx_bytes - lastDataRef.current.tx

            const rxBps = Math.max(0, (rxBytesDiff / timeDiffSec) * 8)
            const txBps = Math.max(0, (txBytesDiff / timeDiffSec) * 8)

            setCurrentRxBps(rxBps)
            setCurrentTxBps(txBps)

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
              if (updated.length > MAX_DATA_POINTS) {
                return updated.slice(-MAX_DATA_POINTS)
              }
              return updated
            })
          }
        }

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
    fetchTraffic()
    intervalRef.current = setInterval(fetchTraffic, 1000)

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
        intervalRef.current = null
      }
    }
  }, [fetchTraffic])

  return (
    <div className="p-4 border-t border-border">
      {/* Header */}
      <div className="flex items-center gap-4 mb-3">
        <span className="text-xs font-medium text-muted-foreground">
          {interfaceName}
        </span>
        {/* Current speed indicators - inline */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <ArrowDown className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              {formatBitsPerSecond(currentRxBps)}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ArrowUp className="h-3 w-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">
              {formatBitsPerSecond(currentTxBps)}
            </span>
          </div>
        </div>
      </div>

      {/* Chart */}
      {loading && trafficData.length === 0 ? (
        <div className="flex items-center justify-center h-32">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          <span className="ml-2 text-sm text-muted-foreground">Collecting data...</span>
        </div>
      ) : error ? (
        <div className="flex items-center justify-center h-32 text-red-500 text-sm">
          {error}
        </div>
      ) : trafficData.length > 0 ? (
        <ChartContainer config={chartConfig} className="h-40 w-full">
          <AreaChart
            data={trafficData}
            margin={{ top: 5, right: 10, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="fillRxInline" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="currentColor" stopOpacity={0.15} />
                <stop offset="95%" stopColor="currentColor" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id="fillTxInline" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="currentColor" stopOpacity={0.25} />
                <stop offset="95%" stopColor="currentColor" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-border/50" />
            <XAxis
              dataKey="time"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={40}
              tick={{ fontSize: 10 }}
              className="text-muted-foreground/70"
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              tickFormatter={formatAxisValue}
              tick={{ fontSize: 10 }}
              width={45}
              className="text-muted-foreground/70"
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
              fill="url(#fillRxInline)"
              className="stroke-muted-foreground/40"
              strokeWidth={1}
              animationDuration={800}
              animationEasing="ease-in-out"
              isAnimationActive={true}
            />
            <Area
              dataKey="tx"
              type="monotone"
              fill="url(#fillTxInline)"
              className="stroke-muted-foreground/60"
              strokeWidth={1}
              animationDuration={800}
              animationEasing="ease-in-out"
              isAnimationActive={true}
            />
          </AreaChart>
        </ChartContainer>
      ) : (
        <div className="flex items-center justify-center h-32 text-muted-foreground text-sm">
          Collecting data...
        </div>
      )}

      {/* Legend */}
      <div className="flex items-center justify-center gap-4 mt-2 text-xs">
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-muted-foreground/40" />
          <span className="text-muted-foreground/70">RX</span>
        </div>
        <div className="flex items-center gap-1">
          <div className="w-2 h-2 rounded-full bg-muted-foreground/60" />
          <span className="text-muted-foreground/70">TX</span>
        </div>
      </div>
    </div>
  )
}
