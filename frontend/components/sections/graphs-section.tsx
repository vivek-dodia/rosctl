"use client"

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid } from "recharts"

const generateData = () =>
  Array.from({ length: 96 }, (_, i) => ({
    time: `${Math.floor(i / 4)}:${(i % 4) * 15 || "00"}`,
    cpu: Math.floor(Math.random() * 40 + 15),
    memory: Math.floor(Math.random() * 30 + 40),
    rxBps: Math.floor(Math.random() * 800 + 100),
    txBps: Math.floor(Math.random() * 400 + 50),
  }))

const data = generateData()

export function GraphsSection() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-lg font-semibold text-foreground">Live Graphs</h2>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* CPU Graph */}
        <div className="bg-card rounded-2xl p-6">
          <h3 className="text-sm font-medium text-foreground mb-4">CPU Usage</h3>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data}>
                <defs>
                  <linearGradient id="cpuGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4ADE80" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4ADE80" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis
                  dataKey="time"
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-popover border border-border p-2 rounded-lg">
                          <p className="text-muted-foreground text-xs">{label}</p>
                          <p className="text-[#4ADE80] text-sm font-medium">{payload[0].value}%</p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Area type="monotone" dataKey="cpu" stroke="#4ADE80" strokeWidth={2} fill="url(#cpuGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Memory Graph */}
        <div className="bg-card rounded-2xl p-6">
          <h3 className="text-sm font-medium text-foreground mb-4">Memory Usage</h3>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data}>
                <defs>
                  <linearGradient id="memGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00B4E6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#00B4E6" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis
                  dataKey="time"
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-popover border border-border p-2 rounded-lg">
                          <p className="text-muted-foreground text-xs">{label}</p>
                          <p className="text-[#00B4E6] text-sm font-medium">{payload[0].value}%</p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Area type="monotone" dataKey="memory" stroke="#00B4E6" strokeWidth={2} fill="url(#memGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Interface Traffic Graph */}
        <div className="bg-card rounded-2xl p-6 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-foreground">Interface Traffic (ether1)</h3>
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#00B4E6]" />
                <span className="text-xs text-muted-foreground">RX</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#4ADE80]" />
                <span className="text-xs text-muted-foreground">TX</span>
              </div>
            </div>
          </div>
          <div className="h-[200px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data}>
                <defs>
                  <linearGradient id="rxGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00B4E6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#00B4E6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="txGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4ADE80" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#4ADE80" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-border" vertical={false} />
                <XAxis
                  dataKey="time"
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  className="text-muted-foreground"
                  tick={{ fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `${v} Mbps`}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-popover border border-border p-2 rounded-lg">
                          <p className="text-muted-foreground text-xs mb-1">{label}</p>
                          <p className="text-[#00B4E6] text-xs">RX: {payload[0].value} Mbps</p>
                          <p className="text-[#4ADE80] text-xs">TX: {payload[1].value} Mbps</p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Area type="monotone" dataKey="rxBps" stroke="#00B4E6" strokeWidth={2} fill="url(#rxGradient)" />
                <Area type="monotone" dataKey="txBps" stroke="#4ADE80" strokeWidth={2} fill="url(#txGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
