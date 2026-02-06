"use client"

import { flows } from "@/lib/flows-registry"
import { ArrowRight } from "lucide-react"

interface FlowsOverviewSectionProps {
  deviceId: number
  onNavigate?: (section: string) => void
  refreshKey?: number
}

export function FlowsOverviewSection({ onNavigate }: FlowsOverviewSectionProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Flows</h2>
        <span className="text-sm text-muted-foreground">{flows.length} available</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {flows.map((flow) => (
          <button
            key={flow.id}
            onClick={() => onNavigate?.(`flow-${flow.id}`)}
            className="bg-card rounded-lg p-5 text-left transition-all hover:bg-secondary/50 group"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary/50 text-foreground shrink-0">
                <flow.icon className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{flow.name}</span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{flow.description}</p>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}
