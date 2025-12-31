"use client"

interface SparklineProps {
  data: number[]
  width?: number
  height?: number
  color?: string
  fillColor?: string
  showDots?: boolean
  className?: string
}

export function Sparkline({
  data,
  width = 80,
  height = 24,
  color = "currentColor",
  fillColor,
  showDots = false,
  className = "",
}: SparklineProps) {
  if (!data || data.length < 2) {
    return (
      <div
        className={`flex items-center justify-center text-muted-foreground/50 ${className}`}
        style={{ width, height }}
      >
        <span className="text-xs">--</span>
      </div>
    )
  }

  const padding = 2
  const effectiveWidth = width - padding * 2
  const effectiveHeight = height - padding * 2

  const max = Math.max(...data, 1) // Ensure minimum of 1 to avoid division by zero
  const min = Math.min(...data, 0)
  const range = max - min || 1

  const points = data.map((value, index) => {
    const x = padding + (index / (data.length - 1)) * effectiveWidth
    const y = padding + effectiveHeight - ((value - min) / range) * effectiveHeight
    return { x, y, value }
  })

  const pathD = points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(" ")

  const fillPathD = fillColor
    ? `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${height - padding} L ${padding} ${height - padding} Z`
    : ""

  return (
    <svg
      width={width}
      height={height}
      className={className}
      viewBox={`0 0 ${width} ${height}`}
    >
      {fillColor && (
        <path
          d={fillPathD}
          fill={fillColor}
          opacity={0.2}
        />
      )}
      <path
        d={pathD}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {showDots && points.map((point, index) => (
        <circle
          key={index}
          cx={point.x}
          cy={point.y}
          r={2}
          fill={color}
        />
      ))}
    </svg>
  )
}

interface MiniBarChartProps {
  data: number[]
  width?: number
  height?: number
  color?: string
  className?: string
  barWidth?: number
  gap?: number
}

export function MiniBarChart({
  data,
  width = 80,
  height = 24,
  color = "currentColor",
  className = "",
  barWidth = 4,
  gap = 2,
}: MiniBarChartProps) {
  if (!data || data.length === 0) {
    return (
      <div
        className={`flex items-center justify-center text-muted-foreground/50 ${className}`}
        style={{ width, height }}
      >
        <span className="text-xs">--</span>
      </div>
    )
  }

  const max = Math.max(...data, 1)
  const padding = 2

  // Calculate how many bars we can fit
  const maxBars = Math.floor((width - padding * 2 + gap) / (barWidth + gap))
  const displayData = data.slice(-maxBars)

  return (
    <svg
      width={width}
      height={height}
      className={className}
      viewBox={`0 0 ${width} ${height}`}
    >
      {displayData.map((value, index) => {
        const barHeight = Math.max(2, (value / max) * (height - padding * 2))
        const x = padding + index * (barWidth + gap)
        const y = height - padding - barHeight
        return (
          <rect
            key={index}
            x={x}
            y={y}
            width={barWidth}
            height={barHeight}
            fill={color}
            rx={1}
            opacity={index === displayData.length - 1 ? 1 : 0.6}
          />
        )
      })}
    </svg>
  )
}
