"use client"

import { useState, useEffect } from "react"
import { useParams, useRouter } from "next/navigation"
import { Header } from "@/components/header"
import { DeviceSidebar } from "@/components/device-sidebar"
import { DeviceHeader } from "@/components/device-header"
import { DeviceStats } from "@/components/device-stats"
import { EditDeviceDialog } from "@/components/edit-device-dialog"
import { InterfacesSection } from "@/components/sections/interfaces-section"
import { IpAddressesSection } from "@/components/sections/ip-addresses-section"
import { IpFirewallSection } from "@/components/sections/ip-firewall-section"
import { IpRoutesSection } from "@/components/sections/ip-routes-section"
import { IpArpSection } from "@/components/sections/ip-arp-section"
import { IpDhcpServerSection } from "@/components/sections/ip-dhcp-server-section"
import { IpDhcpClientSection } from "@/components/sections/ip-dhcp-client-section"
import { IpDnsSection } from "@/components/sections/ip-dns-section"
import { SystemResourcesSection } from "@/components/sections/system-resources-section"
import { SystemIdentitySection } from "@/components/sections/system-identity-section"
import { SystemSchedulerSection } from "@/components/sections/system-scheduler-section"
import { SystemScriptsSection } from "@/components/sections/system-scripts-section"
import { SystemUsersSection } from "@/components/sections/system-users-section"
import { SystemBackupSection } from "@/components/sections/system-backup-section"
import { SystemRebootSection } from "@/components/sections/system-reboot-section"
import { NeighborsSection } from "@/components/sections/neighbors-section"
import { WirelessSection } from "@/components/sections/wireless-section"
import { BridgeSection } from "@/components/sections/bridge-section"
import { ToolsSection } from "@/components/sections/tools-section"
import { UserManagerSection } from "@/components/sections/user-manager-section"
import { QueuesSection } from "@/components/sections/queues-section"
import { TerminalSection } from "@/components/sections/terminal-section"
import { GraphsSection } from "@/components/sections/graphs-section"
import { Terminal } from "@/components/terminal"
import { api, Device } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { Loader2, Terminal as TerminalIcon, ShieldX, Radio } from "lucide-react"

export default function DevicePage() {
  const params = useParams()
  const router = useRouter()
  const { canManageDevices } = useAuth()
  const id = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)

  // Terminal is only accessible if device has it enabled AND user has permission
  const canAccessTerminal = canManageDevices

  // Check if device is in agent mode
  const isAgentMode = device?.connection_mode === "agent"

  const fetchDevice = async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await api.getDevice(id)
      setDevice(data)
      // Set default section
      if (activeSection === null) {
        setActiveSection("interfaces")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch device")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (id) {
      fetchDevice()
    }
  }, [id])

  const handleDelete = async () => {
    if (!device) return
    if (!confirm(`Are you sure you want to remove "${device.identity || device.name || device.host}"?`)) {
      return
    }
    try {
      await api.deleteDevice(device.id)
      router.push("/")
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete device")
    }
  }

  const renderSection = () => {
    if (!device || !activeSection) return null

    // For agent mode devices, some sections still require direct API connection
    // Sections with fetch support: interfaces, ip-addresses, ip-routes, ip-arp,
    // ip-firewall, ip-dhcp-server, neighbors
    const agentRestrictedSections = [
      "ip-dhcp-client", "ip-dns", "system-resources",
      "system-identity", "system-scheduler", "system-scripts", "system-users",
      "system-backup", "wireless", "bridge", "tools",
      "user-manager", "queues", "graphs"
    ]

    if (isAgentMode && agentRestrictedSections.includes(activeSection)) {
      return (
        <div className="flex flex-col items-center justify-center h-64 bg-card border border-border rounded-lg gap-4">
          <Radio className="h-12 w-12 text-purple-400/50" />
          <div className="text-center">
            <p className="text-muted-foreground">This section requires direct API connection</p>
            <p className="text-sm text-muted-foreground/70 mt-1">
              Agent mode devices support: Interfaces, IP Addresses, Routes, ARP, Firewall, DHCP Leases, Neighbors
            </p>
          </div>
          <button
            onClick={() => setActiveSection("interfaces")}
            className="px-4 py-2 bg-purple-500/20 text-purple-300 rounded-lg hover:bg-purple-500/30 transition-colors text-sm"
          >
            View Interfaces
          </button>
        </div>
      )
    }

    switch (activeSection) {
      case "interfaces":
        return <InterfacesSection deviceId={device.id} />
      case "ip-addresses":
        return <IpAddressesSection deviceId={device.id} />
      case "ip-firewall":
        return <IpFirewallSection deviceId={device.id} />
      case "ip-routes":
        return <IpRoutesSection deviceId={device.id} />
      case "ip-arp":
        return <IpArpSection deviceId={device.id} />
      case "ip-dhcp-server":
        return <IpDhcpServerSection deviceId={device.id} />
      case "ip-dhcp-client":
        return <IpDhcpClientSection deviceId={device.id} />
      case "ip-dns":
        return <IpDnsSection deviceId={device.id} />
      case "system-resources":
        return <SystemResourcesSection deviceId={device.id} />
      case "system-identity":
        return <SystemIdentitySection deviceId={device.id} />
      case "system-scheduler":
        return <SystemSchedulerSection deviceId={device.id} />
      case "system-scripts":
        return <SystemScriptsSection deviceId={device.id} />
      case "system-users":
        return <SystemUsersSection deviceId={device.id} />
      case "system-backup":
        return <SystemBackupSection deviceId={device.id} />
      case "system-reboot":
        return <SystemRebootSection deviceId={device.id} />
      case "neighbors":
        return <NeighborsSection deviceId={device.id} />
      case "wireless":
        return <WirelessSection deviceId={device.id} />
      case "bridge":
        return <BridgeSection deviceId={device.id} />
      case "tools":
        return <ToolsSection deviceId={device.id} />
      case "user-manager":
        return <UserManagerSection deviceId={device.id} />
      case "queues":
        return <QueuesSection deviceId={device.id} />
      case "firewall":
        return <IpFirewallSection deviceId={device.id} />
      case "terminal":
        // Check user permission first
        if (!canAccessTerminal) {
          return (
            <div className="flex flex-col items-center justify-center h-64 bg-card rounded-lg gap-4">
              <ShieldX className="h-12 w-12 text-muted-foreground/50" />
              <div className="text-center">
                <p className="text-muted-foreground">Terminal access is restricted</p>
                <p className="text-sm text-muted-foreground/70 mt-1">
                  Viewers do not have permission to access the terminal
                </p>
              </div>
            </div>
          )
        }
        if (!device.terminal_enabled) {
          return (
            <div className="flex flex-col items-center justify-center h-64 bg-card rounded-lg gap-4">
              <TerminalIcon className="h-12 w-12 text-muted-foreground/50" />
              <div className="text-center">
                <p className="text-muted-foreground">SSH Terminal is not configured for this device</p>
                <p className="text-sm text-muted-foreground/70 mt-1">
                  Enable SSH Terminal to use this feature
                </p>
              </div>
              <button
                onClick={() => setEditDialogOpen(true)}
                className="px-4 py-2 bg-foreground text-white rounded-lg hover:bg-[#00A0CC] transition-colors text-sm"
              >
                Configure SSH Terminal
              </button>
            </div>
          )
        }
        return <Terminal deviceId={device.id} deviceName={device.identity || device.name || device.host} />
      case "graphs":
        return <GraphsSection />
      default:
        return (
          <div className="flex items-center justify-center h-64 bg-card rounded-lg">
            <p className="text-muted-foreground">
              Section <span className="text-foreground font-medium">{activeSection}</span> - Coming soon
            </p>
          </div>
        )
    }
  }

  if (loading) {
    return (
      <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
        <Header />
        <div className="flex items-center justify-center h-full">
          <Loader2 className="h-8 w-8 animate-spin text-foreground" />
        </div>
      </div>
    )
  }

  if (error || !device) {
    return (
      <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
        <Header />
        <div className="flex items-center justify-center h-full">
          <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-6 text-center">
            <p className="text-red-500">{error || "Device not found"}</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-4 p-4 pt-14 min-h-full">
          <DeviceSidebar
            activeSection={activeSection || "interfaces"}
            onSectionChange={setActiveSection}
            terminalEnabled={device.terminal_enabled && canAccessTerminal}
            canManageDevices={canManageDevices}
            isAgentMode={isAgentMode}
          />

          <div className="flex-1 flex flex-col gap-4 min-w-0">
            <DeviceHeader
              device={device}
              onEdit={() => setEditDialogOpen(true)}
              onDelete={handleDelete}
            />
            <DeviceStats device={device} />

            {renderSection()}
          </div>
        </main>
      </div>

      <EditDeviceDialog
        device={device}
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}
        onDeviceUpdated={fetchDevice}
      />
    </div>
  )
}
