import { Search } from "lucide-react"
import type React from "react"

export interface FlowDefinition {
  id: string
  name: string
  description: string
  icon: React.ElementType
  inputType: "text"
  inputPlaceholder: string
  inputValidation?: (value: string) => boolean
}

// Validate MAC address input - accepts partial MACs, min 2 hex chars
function isValidMacInput(value: string): boolean {
  const cleaned = value.replace(/[:\-.\s]/g, "")
  return /^[0-9a-fA-F]{2,}$/.test(cleaned)
}

export const flows: FlowDefinition[] = [
  {
    id: "mac-trace",
    name: "MAC Address Trace",
    description: "Trace a MAC address across ARP, DHCP, bridge tables, interfaces, VLANs, and logs to locate a device on the network.",
    icon: Search,
    inputType: "text",
    inputPlaceholder: "Enter MAC address (e.g. AA:BB:CC:DD:EE:FF)",
    inputValidation: isValidMacInput,
  },
]

export function getFlowById(id: string): FlowDefinition | undefined {
  return flows.find((f) => f.id === id)
}
