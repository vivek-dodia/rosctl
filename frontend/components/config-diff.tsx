"use client"

import { ChevronLeft, Check, AlertTriangle, Play, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useState } from "react"

const diffData = [
  {
    device: "RB4011-HQ",
    ip: "192.168.88.1",
    status: "ready",
    changes: [
      {
        type: "add",
        line: 'add chain=input action=accept connection-state=established,related comment="Accept established"',
      },
      { type: "add", line: 'add chain=input action=accept protocol=icmp comment="Accept ICMP"' },
      { type: "add", line: 'add chain=input action=drop in-interface-list=WAN comment="Drop from WAN"' },
    ],
  },
  {
    device: "hAP-ac3-Branch1",
    ip: "192.168.1.1",
    status: "ready",
    changes: [
      {
        type: "add",
        line: 'add chain=input action=accept connection-state=established,related comment="Accept established"',
      },
      { type: "remove", line: "add chain=input action=accept src-address=0.0.0.0/0" },
      { type: "add", line: 'add chain=input action=accept src-address=192.168.88.0/24 comment="Accept from LAN"' },
    ],
  },
  {
    device: "RB5009-Office",
    ip: "192.168.2.1",
    status: "warning",
    warning: "Device has custom firewall rules that may conflict",
    changes: [
      { type: "add", line: "add chain=input action=accept connection-state=established,related" },
      { type: "modify", line: "chain=forward action=drop → chain=forward action=accept connection-state=established" },
    ],
  },
]

interface ConfigDiffProps {
  onBack: () => void
}

export function ConfigDiff({ onBack }: ConfigDiffProps) {
  const [rolloutMode, setRolloutMode] = useState<"immediate" | "staged">("immediate")
  const [isDeploying, setIsDeploying] = useState(false)

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Review Changes</h2>
            <p className="text-sm text-muted-foreground">Review configuration diff before deployment</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {/* Rollout Mode */}
          <div className="flex items-center gap-1 p-1 bg-card rounded-lg">
            <button
              onClick={() => setRolloutMode("immediate")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
                rolloutMode === "immediate"
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Immediate
            </button>
            <button
              onClick={() => setRolloutMode("staged")}
              className={`px-3 py-1.5 text-sm rounded-md transition-colors flex items-center gap-1 ${
                rolloutMode === "staged"
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="h-3 w-3" />
              Staged
            </button>
          </div>

          <Button
            className="bg-foreground text-white hover:bg-[#00A0CC]"
            disabled={isDeploying}
            onClick={() => setIsDeploying(true)}
          >
            <Play className="h-4 w-4 mr-1" />
            {isDeploying ? "Deploying..." : "Deploy"}
          </Button>
        </div>
      </div>

      {/* Diff View */}
      <div className="flex flex-col gap-4">
        {diffData.map((item) => (
          <div key={item.device} className="bg-card rounded-lg overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <div className="flex items-center gap-3">
                <span className="font-medium text-foreground">{item.device}</span>
                <code className="text-xs text-foreground bg-foreground/10 px-2 py-0.5 rounded">{item.ip}</code>
              </div>
              <div className="flex items-center gap-2">
                {item.status === "ready" ? (
                  <span className="flex items-center gap-1 text-xs text-[#4ADE80]">
                    <Check className="h-3 w-3" />
                    Ready
                  </span>
                ) : (
                  <span className="flex items-center gap-1 text-xs text-[#F59E0B]">
                    <AlertTriangle className="h-3 w-3" />
                    Warning
                  </span>
                )}
              </div>
            </div>

            {item.warning && (
              <div className="px-4 py-2 bg-[#F59E0B]/10 border-b border-[#F59E0B]/20">
                <p className="text-xs text-[#F59E0B]">{item.warning}</p>
              </div>
            )}

            <div className="p-4 font-mono text-sm">
              {item.changes.map((change, i) => (
                <div
                  key={i}
                  className={`py-1 px-2 rounded ${
                    change.type === "add"
                      ? "bg-[#4ADE80]/10 text-[#4ADE80]"
                      : change.type === "remove"
                        ? "bg-[#EF4444]/10 text-[#EF4444]"
                        : "bg-[#F59E0B]/10 text-[#F59E0B]"
                  }`}
                >
                  <span className="mr-2">{change.type === "add" ? "+" : change.type === "remove" ? "-" : "~"}</span>
                  {change.line}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
