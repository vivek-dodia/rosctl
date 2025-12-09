"use client"

import { FileCode, Plus, Shield, Wifi, Network, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"

const templates = [
  {
    id: "firewall-basic",
    name: "Basic Firewall",
    description: "Standard input/forward rules",
    icon: Shield,
    lastModified: "2 days ago",
  },
  {
    id: "wifi-guest",
    name: "Guest WiFi Setup",
    description: "Isolated guest network config",
    icon: Wifi,
    lastModified: "1 week ago",
  },
  {
    id: "vlan-setup",
    name: "VLAN Configuration",
    description: "Multi-VLAN bridge setup",
    icon: Network,
    lastModified: "3 days ago",
  },
  {
    id: "ntp-sync",
    name: "NTP Synchronization",
    description: "Time server configuration",
    icon: Clock,
    lastModified: "1 month ago",
  },
]

interface ConfigTemplatesProps {
  selectedTemplate: string | null
  onSelectTemplate: (id: string) => void
}

export function ConfigTemplates({ selectedTemplate, onSelectTemplate }: ConfigTemplatesProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">Templates</h2>
        <Button size="sm" variant="outline">
          <Plus className="h-4 w-4 mr-1" />
          New
        </Button>
      </div>

      <div className="flex flex-col gap-2">
        {templates.map((template) => (
          <button
            key={template.id}
            onClick={() => onSelectTemplate(template.id)}
            className={`flex items-start gap-3 p-4 rounded-xl text-left transition-colors ${
              selectedTemplate === template.id
                ? "bg-foreground/10 border border-foreground/30"
                : "bg-card border border-transparent hover:bg-secondary"
            }`}
          >
            <div className={`p-2 rounded-lg ${selectedTemplate === template.id ? "bg-foreground/20" : "bg-secondary"}`}>
              <template.icon
                className={`h-5 w-5 ${selectedTemplate === template.id ? "text-foreground" : "text-muted-foreground"}`}
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`font-medium ${selectedTemplate === template.id ? "text-foreground" : "text-foreground"}`}
                >
                  {template.name}
                </span>
              </div>
              <p className="text-sm text-muted-foreground truncate">{template.description}</p>
              <p className="text-xs text-muted-foreground mt-1">Modified {template.lastModified}</p>
            </div>
          </button>
        ))}

        <button className="flex items-center gap-3 p-4 bg-card rounded-xl text-left hover:bg-secondary transition-colors border border-dashed border-border">
          <div className="p-2 bg-secondary rounded-lg">
            <FileCode className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <span className="text-muted-foreground font-medium">Import Template</span>
            <p className="text-sm text-muted-foreground">Upload .rsc file</p>
          </div>
        </button>
      </div>
    </div>
  )
}
