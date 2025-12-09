"use client"

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts"

const data = Array.from({ length: 24 }, (_, i) => ({
  time: `${i}:00`,
  download: Math.floor(Math.random() * 500 + 200),
  upload: Math.floor(Math.random() * 200 + 50),
}))

export function BandwidthChart() {
  return (
    <div className="flex flex-col gap-4 p-6 bg-card rounded-2xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Aggregate Bandwidth</h2>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[#00B4E6]" />
            <span className="text-sm text-muted-foreground">Download</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[#4ADE80]" />
            <span className="text-sm text-muted-foreground">Upload</span>
          </div>
        </div>
      </div>

      <div className="h-[200px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <defs>
              <linearGradient id="downloadGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#00B4E6" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#00B4E6" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="uploadGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="#4ADE80" stopOpacity={0.3} />
                <stop offset="95%" stopColor="#4ADE80" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
            <XAxis
              dataKey="time"
              className="text-muted-foreground"
              tick={{ fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              className="text-muted-foreground"
              tick={{ fontSize: 12 }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(v) => `${v} Mbps`}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="bg-popover border border-border p-3 rounded-lg shadow-xl">
                      <p className="text-muted-foreground text-sm mb-1">{label}</p>
                      <p className="text-[#00B4E6] text-sm">Down: {payload[0].value} Mbps</p>
                      <p className="text-[#4ADE80] text-sm">Up: {payload[1].value} Mbps</p>
                    </div>
                  )
                }
                return null
              }}
            />
            <Area type="monotone" dataKey="download" stroke="#00B4E6" strokeWidth={2} fill="url(#downloadGradient)" />
            <Area type="monotone" dataKey="upload" stroke="#4ADE80" strokeWidth={2} fill="url(#uploadGradient)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
