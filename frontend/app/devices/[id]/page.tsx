"use client"

import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Header } from "@/components/header"
import { DeviceSidebar } from "@/components/device-sidebar"
import { DeviceHeader } from "@/components/device-header"
import { EditDeviceDialog } from "@/components/edit-device-dialog"
import { Terminal } from "@/components/terminal"
import { DeviceCommandPalette } from "@/components/device-command-palette"
import { api, Device } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { StagingProvider } from "@/contexts/staging-context"
import { ApDashboard } from "@/components/simple-view/ap-dashboard"
import { OobDashboard } from "@/components/simple-view/oob-dashboard"
import { SwitchDashboard } from "@/components/simple-view/switch-dashboard"
import { RouterDashboard } from "@/components/simple-view/router-dashboard"
import { hasSimpleView, loadViewMode, saveViewMode, simpleViewKind, type DeviceViewMode } from "@/lib/device-roles"
import { Loader2, Terminal as TerminalIcon, ShieldX } from "lucide-react"

// Lazy-load all section components - only the active section gets imported
const InterfacesSection = lazy(() => import("@/components/sections/interfaces-section").then(m => ({ default: m.InterfacesSection })))
const InterfacesOverviewSection = lazy(() => import("@/components/sections/interfaces-overview-section").then(m => ({ default: m.InterfacesOverviewSection })))
const IpAddressesSection = lazy(() => import("@/components/sections/ip-addresses-section").then(m => ({ default: m.IpAddressesSection })))
const IpOverviewSection = lazy(() => import("@/components/sections/ip-overview-section").then(m => ({ default: m.IpOverviewSection })))
const IpFirewallSection = lazy(() => import("@/components/sections/ip-firewall-section").then(m => ({ default: m.IpFirewallSection })))
const IpRoutesSection = lazy(() => import("@/components/sections/ip-routes-section").then(m => ({ default: m.IpRoutesSection })))
const IpArpSection = lazy(() => import("@/components/sections/ip-arp-section").then(m => ({ default: m.IpArpSection })))
const IpDhcpServerSection = lazy(() => import("@/components/sections/ip-dhcp-server-section").then(m => ({ default: m.IpDhcpServerSection })))
const IpDhcpClientSection = lazy(() => import("@/components/sections/ip-dhcp-client-section").then(m => ({ default: m.IpDhcpClientSection })))
const IpDnsSection = lazy(() => import("@/components/sections/ip-dns-section").then(m => ({ default: m.IpDnsSection })))
const SystemResourcesSection = lazy(() => import("@/components/sections/system-resources-section").then(m => ({ default: m.SystemResourcesSection })))
const SystemIdentitySection = lazy(() => import("@/components/sections/system-identity-section").then(m => ({ default: m.SystemIdentitySection })))
const SystemSchedulerSection = lazy(() => import("@/components/sections/system-scheduler-section").then(m => ({ default: m.SystemSchedulerSection })))
const SystemScriptsSection = lazy(() => import("@/components/sections/system-scripts-section").then(m => ({ default: m.SystemScriptsSection })))
const SystemUsersSection = lazy(() => import("@/components/sections/system-users-section").then(m => ({ default: m.SystemUsersSection })))
const SystemBackupSection = lazy(() => import("@/components/sections/system-backup-section").then(m => ({ default: m.SystemBackupSection })))
const SystemRebootSection = lazy(() => import("@/components/sections/system-reboot-section").then(m => ({ default: m.SystemRebootSection })))
const NeighborsSection = lazy(() => import("@/components/sections/neighbors-section").then(m => ({ default: m.NeighborsSection })))
const WirelessSection = lazy(() => import("@/components/sections/wireless-section").then(m => ({ default: m.WirelessSection })))
const BridgeSection = lazy(() => import("@/components/sections/bridge-section").then(m => ({ default: m.BridgeSection })))
const BridgeOverviewSection = lazy(() => import("@/components/sections/bridge-overview-section").then(m => ({ default: m.BridgeOverviewSection })))
const BridgePortsSection = lazy(() => import("@/components/sections/bridge-ports-section").then(m => ({ default: m.BridgePortsSection })))
const BridgeVlansSection = lazy(() => import("@/components/sections/bridge-vlans-section").then(m => ({ default: m.BridgeVlansSection })))
const BridgeHostsSection = lazy(() => import("@/components/sections/bridge-hosts-section").then(m => ({ default: m.BridgeHostsSection })))
const ToolsSection = lazy(() => import("@/components/sections/tools-section").then(m => ({ default: m.ToolsSection })))
const UserManagerSection = lazy(() => import("@/components/sections/user-manager-section").then(m => ({ default: m.UserManagerSection })))
const QueuesSection = lazy(() => import("@/components/sections/queues-section").then(m => ({ default: m.QueuesSection })))
const GraphsSection = lazy(() => import("@/components/sections/graphs-section").then(m => ({ default: m.GraphsSection })))
const LogsSection = lazy(() => import("@/components/sections/logs-section").then(m => ({ default: m.LogsSection })))
const FilesSection = lazy(() => import("@/components/sections/files-section").then(m => ({ default: m.FilesSection })))
const PackagesSection = lazy(() => import("@/components/sections/packages-section").then(m => ({ default: m.PackagesSection })))
const ServicesSection = lazy(() => import("@/components/sections/services-section").then(m => ({ default: m.ServicesSection })))
const HealthSection = lazy(() => import("@/components/sections/health-section").then(m => ({ default: m.HealthSection })))
const CertificatesSection = lazy(() => import("@/components/sections/certificates-section").then(m => ({ default: m.CertificatesSection })))
const ContainersSection = lazy(() => import("@/components/sections/containers-section").then(m => ({ default: m.ContainersSection })))
const IPv6Section = lazy(() => import("@/components/sections/ipv6-section").then(m => ({ default: m.IPv6Section })))
const HotspotSection = lazy(() => import("@/components/sections/hotspot-section").then(m => ({ default: m.HotspotSection })))
const WireGuardSection = lazy(() => import("@/components/sections/wireguard-section").then(m => ({ default: m.WireGuardSection })))
const CapsManSection = lazy(() => import("@/components/sections/capsman-section").then(m => ({ default: m.CapsManSection })))
const PPPSection = lazy(() => import("@/components/sections/ppp-section").then(m => ({ default: m.PPPSection })))
const FirewallNatSection = lazy(() => import("@/components/sections/firewall-nat-section").then(m => ({ default: m.FirewallNatSection })))
const FirewallOverviewSection = lazy(() => import("@/components/sections/firewall-overview-section").then(m => ({ default: m.FirewallOverviewSection })))
const FirewallMangleSection = lazy(() => import("@/components/sections/firewall-mangle-section").then(m => ({ default: m.FirewallMangleSection })))
const FirewallConnectionsSection = lazy(() => import("@/components/sections/firewall-connections-section").then(m => ({ default: m.FirewallConnectionsSection })))
const FirewallAddressListsSection = lazy(() => import("@/components/sections/firewall-address-lists-section").then(m => ({ default: m.FirewallAddressListsSection })))
const VlansSection = lazy(() => import("@/components/sections/vlans-section").then(m => ({ default: m.VlansSection })))
const BondingSection = lazy(() => import("@/components/sections/bonding-section").then(m => ({ default: m.BondingSection })))
const TunnelsSection = lazy(() => import("@/components/sections/tunnels-section").then(m => ({ default: m.TunnelsSection })))
const L2tpSection = lazy(() => import("@/components/sections/l2tp-section").then(m => ({ default: m.L2tpSection })))
const SstpSection = lazy(() => import("@/components/sections/sstp-section").then(m => ({ default: m.SstpSection })))
const OpenVpnSection = lazy(() => import("@/components/sections/openvpn-section").then(m => ({ default: m.OpenVpnSection })))
const IpsecSection = lazy(() => import("@/components/sections/ipsec-section").then(m => ({ default: m.IpsecSection })))
const RoutingSection = lazy(() => import("@/components/sections/routing-section").then(m => ({ default: m.RoutingSection })))
const RoutingOverviewSection = lazy(() => import("@/components/sections/routing-overview-section").then(m => ({ default: m.RoutingOverviewSection })))
const VpnOverviewSection = lazy(() => import("@/components/sections/vpn-overview-section").then(m => ({ default: m.VpnOverviewSection })))
const ToolsOverviewSection = lazy(() => import("@/components/sections/tools-overview-section").then(m => ({ default: m.ToolsOverviewSection })))
const SwitchOverviewSection = lazy(() => import("@/components/sections/switch-overview-section").then(m => ({ default: m.SwitchOverviewSection })))
const HotspotOverviewSection = lazy(() => import("@/components/sections/hotspot-overview-section").then(m => ({ default: m.HotspotOverviewSection })))
const SystemNtpSection = lazy(() => import("@/components/sections/system-ntp-section").then(m => ({ default: m.SystemNtpSection })))
const SystemClockSection = lazy(() => import("@/components/sections/system-clock-section").then(m => ({ default: m.SystemClockSection })))
const SystemRouterboardSection = lazy(() => import("@/components/sections/system-routerboard-section").then(m => ({ default: m.SystemRouterboardSection })))
const SystemLicenseSection = lazy(() => import("@/components/sections/system-license-section").then(m => ({ default: m.SystemLicenseSection })))
const SystemHistorySection = lazy(() => import("@/components/sections/system-history-section").then(m => ({ default: m.SystemHistorySection })))
const SnmpSection = lazy(() => import("@/components/sections/snmp-section").then(m => ({ default: m.SnmpSection })))
const DhcpLeasesSection = lazy(() => import("@/components/sections/dhcp-leases-section").then(m => ({ default: m.DhcpLeasesSection })))
const NetwatchSection = lazy(() => import("@/components/sections/netwatch-section").then(m => ({ default: m.NetwatchSection })))
const InterfaceListsSection = lazy(() => import("@/components/sections/interface-lists-section").then(m => ({ default: m.InterfaceListsSection })))
const RadiusSection = lazy(() => import("@/components/sections/radius-section").then(m => ({ default: m.RadiusSection })))
const SwitchSection = lazy(() => import("@/components/sections/switch-section").then(m => ({ default: m.SwitchSection })))
const PppoeServerSection = lazy(() => import("@/components/sections/pppoe-server-section").then(m => ({ default: m.PppoeServerSection })))
const VrrpSection = lazy(() => import("@/components/sections/vrrp-section").then(m => ({ default: m.VrrpSection })))
const Layer7Section = lazy(() => import("@/components/sections/layer7-section").then(m => ({ default: m.Layer7Section })))
const TrafficFlowSection = lazy(() => import("@/components/sections/traffic-flow-section").then(m => ({ default: m.TrafficFlowSection })))
const EmailSection = lazy(() => import("@/components/sections/email-section").then(m => ({ default: m.EmailSection })))
const MplsSection = lazy(() => import("@/components/sections/mpls-section").then(m => ({ default: m.MplsSection })))
const GpsSection = lazy(() => import("@/components/sections/gps-section").then(m => ({ default: m.GpsSection })))
const SmsSection = lazy(() => import("@/components/sections/sms-section").then(m => ({ default: m.SmsSection })))
const PoeSection = lazy(() => import("@/components/sections/poe-section").then(m => ({ default: m.PoeSection })))
const LedsSection = lazy(() => import("@/components/sections/leds-section").then(m => ({ default: m.LedsSection })))
const LcdSection = lazy(() => import("@/components/sections/lcd-section").then(m => ({ default: m.LcdSection })))
const UpsSection = lazy(() => import("@/components/sections/ups-section").then(m => ({ default: m.UpsSection })))
const KidControlSection = lazy(() => import("@/components/sections/kid-control-section").then(m => ({ default: m.KidControlSection })))
const ZerotierSection = lazy(() => import("@/components/sections/zerotier-section").then(m => ({ default: m.ZerotierSection })))
const IotSection = lazy(() => import("@/components/sections/iot-section").then(m => ({ default: m.IotSection })))
const IpPoolsSection = lazy(() => import("@/components/sections/ip-pools-section").then(m => ({ default: m.IpPoolsSection })))
const PppSecretsSection = lazy(() => import("@/components/sections/ppp-secrets-section").then(m => ({ default: m.PppSecretsSection })))
const PppProfilesSection = lazy(() => import("@/components/sections/ppp-profiles-section").then(m => ({ default: m.PppProfilesSection })))
const DhcpNetworksSection = lazy(() => import("@/components/sections/dhcp-networks-section").then(m => ({ default: m.DhcpNetworksSection })))
const FirewallRawSection = lazy(() => import("@/components/sections/firewall-raw-section").then(m => ({ default: m.FirewallRawSection })))
const CloudSection = lazy(() => import("@/components/sections/cloud-section").then(m => ({ default: m.CloudSection })))
const LoggingSection = lazy(() => import("@/components/sections/logging-section").then(m => ({ default: m.LoggingSection })))
const WatchdogSection = lazy(() => import("@/components/sections/watchdog-section").then(m => ({ default: m.WatchdogSection })))
const DiskSection = lazy(() => import("@/components/sections/disk-section").then(m => ({ default: m.DiskSection })))
const PartitionsSection = lazy(() => import("@/components/sections/partitions-section").then(m => ({ default: m.PartitionsSection })))
const ConsoleSection = lazy(() => import("@/components/sections/console-section").then(m => ({ default: m.ConsoleSection })))
const NoteSection = lazy(() => import("@/components/sections/note-section").then(m => ({ default: m.NoteSection })))
const BfdSection = lazy(() => import("@/components/sections/bfd-section").then(m => ({ default: m.BfdSection })))
const IgmpProxySection = lazy(() => import("@/components/sections/igmp-proxy-section").then(m => ({ default: m.IgmpProxySection })))
const PimSection = lazy(() => import("@/components/sections/pim-section").then(m => ({ default: m.PimSection })))
const HotspotWalledGardenSection = lazy(() => import("@/components/sections/hotspot-walled-garden-section").then(m => ({ default: m.HotspotWalledGardenSection })))
const HotspotUsersSection = lazy(() => import("@/components/sections/hotspot-users-section").then(m => ({ default: m.HotspotUsersSection })))
const HotspotActiveSection = lazy(() => import("@/components/sections/hotspot-active-section").then(m => ({ default: m.HotspotActiveSection })))
const WebProxySection = lazy(() => import("@/components/sections/web-proxy-section").then(m => ({ default: m.WebProxySection })))
const UpnpSection = lazy(() => import("@/components/sections/upnp-section").then(m => ({ default: m.UpnpSection })))
const SocksSection = lazy(() => import("@/components/sections/socks-section").then(m => ({ default: m.SocksSection })))
const GraphingSection = lazy(() => import("@/components/sections/graphing-section").then(m => ({ default: m.GraphingSection })))
const SnifferSection = lazy(() => import("@/components/sections/sniffer-section").then(m => ({ default: m.SnifferSection })))
const ProfileSection = lazy(() => import("@/components/sections/profile-section").then(m => ({ default: m.ProfileSection })))
const SystemOverviewSection = lazy(() => import("@/components/sections/system-overview-section").then(m => ({ default: m.SystemOverviewSection })))
const BackupsSection = lazy(() => import("@/components/sections/backups-section").then(m => ({ default: m.BackupsSection })))
const MacTraceSection = lazy(() => import("@/components/sections/flows/mac-trace-section").then(m => ({ default: m.MacTraceSection })))
const RomonSection = lazy(() => import("@/components/sections/romon-section").then(m => ({ default: m.RomonSection })))
const DhcpClientsSection = lazy(() => import("@/components/sections/dhcp-clients-section").then(m => ({ default: m.DhcpClientsSection })))

function SectionLoader() {
  return (
    <div className="flex items-center justify-center h-64 bg-card rounded-lg">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  )
}

export default function DevicePage() {
  const params = useParams()
  const router = useRouter()
  const searchParams = useSearchParams()
  const { canManageDevices } = useAuth()
  const id = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeSection, setActiveSection] = useState<string | null>(null)
  const [editDialogOpen, setEditDialogOpen] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
  // Simple (role dashboard) vs Advanced (sidebar + sections). Defaults from the role, remembered per device.
  const [viewMode, setViewMode] = useState<DeviceViewMode>("advanced")
  const viewModeInitialized = useRef(false)

  const handleViewModeChange = useCallback((mode: DeviceViewMode) => {
    setViewMode(mode)
    saveViewMode(id, mode)
  }, [id])

  // From the simple view: jump into the full view, optionally straight to a section
  const openAdvanced = useCallback((section?: string) => {
    if (section) setActiveSection(section)
    handleViewModeChange("advanced")
  }, [handleViewModeChange])

  const handleRefresh = useCallback(() => {
    setIsRefreshing(true)
    setRefreshKey(k => k + 1)
    // Reset refreshing state after a short delay
    setTimeout(() => setIsRefreshing(false), 1000)
  }, [])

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
      if (!viewModeInitialized.current) {
        // `?view=simple` (the Sites page's router button) opens the Simple view whatever was last used
        const forceSimple = searchParams.get("view") === "simple" && hasSimpleView(data.role)
        setViewMode(forceSimple ? "simple" : loadViewMode(id) ?? (hasSimpleView(data.role) ? "simple" : "advanced"))
        viewModeInitialized.current = true
      }
      // Set default section (functional update so a `?section=` param set meanwhile is not overridden)
      setActiveSection(prev => prev ?? "interfaces")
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

  // Poll for status updates every 5 seconds
  const statusPollInterval = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => {
    if (!device || loading) return

    const pollStatus = async () => {
      try {
        const result = await api.getDevicesStatus()
        const statusUpdate = result.statuses.find(s => s.id === device.id)
        if (statusUpdate && (statusUpdate.status !== device.status || statusUpdate.last_seen !== device.last_seen)) {
          setDevice(prev => prev ? {
            ...prev,
            status: statusUpdate.status,
            last_seen: statusUpdate.last_seen,
          } : null)
        }
      } catch (err) {
        // Silent fail for status polling
      }
    }

    const startPolling = () => {
      if (!statusPollInterval.current) {
        statusPollInterval.current = setInterval(pollStatus, 15000)
      }
    }

    const stopPolling = () => {
      if (statusPollInterval.current) {
        clearInterval(statusPollInterval.current)
        statusPollInterval.current = null
      }
    }

    const handleVisibility = () => {
      if (document.hidden) {
        stopPolling()
      } else {
        pollStatus()
        startPolling()
      }
    }

    startPolling()
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      stopPolling()
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [device?.id, loading])

  // Keyboard shortcut for command palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault()
        setCommandPaletteOpen(true)
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [])

  // Handle section query param for navigation from CRUD pages
  useEffect(() => {
    const sectionParam = searchParams.get("section")
    if (sectionParam) {
      setActiveSection(sectionParam)
    }
  }, [searchParams])

  const handleDelete = async () => {
    if (!device) return
    if (!confirm(`Are you sure you want to remove "${device.identity || device.name || device.host}"?`)) {
      return
    }
    try {
      await api.deleteDevice(device.id)
      router.push("/devices")
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to delete device")
    }
  }

  const renderSection = () => {
    if (!device || !activeSection) return null

    // Both direct API and agent mode use RouterOS API for all sections
    // Agent mode routes commands through WebSocket -> Agent -> Local API

    switch (activeSection) {
      // Flows
      case "flow-mac-trace":
        return <MacTraceSection deviceId={device.id} refreshKey={refreshKey} />
      case "interfaces-overview":
        return <InterfacesOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "interfaces":
        return <InterfacesSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-overview":
        return <IpOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "ip-addresses":
        return <IpAddressesSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-firewall":
        return <IpFirewallSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-routes":
        return <IpRoutesSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-arp":
        return <IpArpSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-dhcp-server":
        return <IpDhcpServerSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-dhcp-client":
        return <IpDhcpClientSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-dns":
        return <IpDnsSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-overview":
        return <SystemOverviewSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-resources":
        return <SystemResourcesSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-identity":
        return <SystemIdentitySection deviceId={device.id} refreshKey={refreshKey} />
      case "system-scheduler":
        return <SystemSchedulerSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-scripts":
        return <SystemScriptsSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-users":
        return <SystemUsersSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-backup":
        return <SystemBackupSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-reboot":
        return <SystemRebootSection deviceId={device.id} refreshKey={refreshKey} />
      case "neighbors":
        return <NeighborsSection deviceId={device.id} refreshKey={refreshKey} deviceInfo={{ identity: device.identity, board: device.board, version: device.version }} />
      case "romon":
        return <RomonSection deviceId={device.id} refreshKey={refreshKey} />
      case "dhcp-clients":
        return <DhcpClientsSection deviceId={device.id} refreshKey={refreshKey} />
      case "wireless":
        return <WirelessSection deviceId={device.id} refreshKey={refreshKey} />
      case "bridge":
        return <BridgeSection deviceId={device.id} refreshKey={refreshKey} />
      case "bridge-overview":
        return <BridgeOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "bridge-ports":
        return <BridgePortsSection deviceId={device.id} refreshKey={refreshKey} />
      case "bridge-vlans":
        return <BridgeVlansSection deviceId={device.id} refreshKey={refreshKey} />
      case "bridge-hosts":
        return <BridgeHostsSection deviceId={device.id} refreshKey={refreshKey} />
      case "tools":
        return <ToolsSection deviceId={device.id} refreshKey={refreshKey} />
      case "user-manager":
        return <UserManagerSection deviceId={device.id} refreshKey={refreshKey} />
      case "queues":
        return <QueuesSection deviceId={device.id} refreshKey={refreshKey} />
      case "firewall":
        return <IpFirewallSection deviceId={device.id} refreshKey={refreshKey} />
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
        // Agent devices use terminal via agent connection (no terminal_enabled check needed)
        if (device.connection_mode === "agent") {
          return (
            <Terminal
              deviceId={device.id}
              deviceName={device.identity || device.name || device.host || undefined}
              connectionMode="agent"
            />
          )
        }
        // Direct mode devices need terminal_enabled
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
        return <Terminal deviceId={device.id} deviceName={device.identity || device.name || device.host || undefined} />
      case "graphs":
        return <GraphsSection />
      case "logs":
        return <LogsSection deviceId={device.id} refreshKey={refreshKey} />
      case "files":
        return <FilesSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-packages":
        return <PackagesSection deviceId={device.id} refreshKey={refreshKey} />
      case "ip-services":
        return <ServicesSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-health":
        return <HealthSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-certificates":
        return <CertificatesSection deviceId={device.id} refreshKey={refreshKey} />
      case "containers":
        return <ContainersSection deviceId={device.id} refreshKey={refreshKey} />
      case "ipv6":
        return <IPv6Section deviceId={device.id} refreshKey={refreshKey} />
      case "ip-hotspot":
        return <HotspotSection deviceId={device.id} refreshKey={refreshKey} />
      case "vpn-wireguard":
        return <WireGuardSection deviceId={device.id} refreshKey={refreshKey} />
      case "capsman":
        return <CapsManSection deviceId={device.id} refreshKey={refreshKey} />
      case "vpn-ppp":
        return <PPPSection deviceId={device.id} refreshKey={refreshKey} />
      // Firewall enhanced sections
      case "firewall-overview":
        return <FirewallOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "firewall-nat":
        return <FirewallNatSection deviceId={device.id} refreshKey={refreshKey} />
      case "firewall-mangle":
        return <FirewallMangleSection deviceId={device.id} refreshKey={refreshKey} />
      case "firewall-connections":
        return <FirewallConnectionsSection deviceId={device.id} refreshKey={refreshKey} />
      case "firewall-address-lists":
        return <FirewallAddressListsSection deviceId={device.id} refreshKey={refreshKey} />
      // Interface type sections
      case "vlans":
        return <VlansSection deviceId={device.id} refreshKey={refreshKey} />
      case "bonding":
        return <BondingSection deviceId={device.id} refreshKey={refreshKey} />
      case "tunnels":
        return <TunnelsSection deviceId={device.id} refreshKey={refreshKey} />
      // VPN overview
      case "vpn-overview":
        return <VpnOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      // More VPN sections
      case "vpn-l2tp":
        return <L2tpSection deviceId={device.id} refreshKey={refreshKey} />
      case "vpn-sstp":
        return <SstpSection deviceId={device.id} refreshKey={refreshKey} />
      case "vpn-openvpn":
        return <OpenVpnSection deviceId={device.id} refreshKey={refreshKey} />
      case "vpn-ipsec":
        return <IpsecSection deviceId={device.id} refreshKey={refreshKey} />
      // Routing sections
      case "routing-overview":
        return <RoutingOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "routing-bgp":
      case "routing-ospf":
      case "routing-tables":
      case "routing-filters":
        return <RoutingSection deviceId={device.id} refreshKey={refreshKey} />
      // System enhanced sections
      case "system-ntp":
        return <SystemNtpSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-clock":
        return <SystemClockSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-routerboard":
        return <SystemRouterboardSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-license":
        return <SystemLicenseSection deviceId={device.id} refreshKey={refreshKey} />
      case "system-history":
        return <SystemHistorySection deviceId={device.id} refreshKey={refreshKey} />
      // SNMP
      case "snmp":
        return <SnmpSection deviceId={device.id} refreshKey={refreshKey} />
      // New sections - Network Management
      case "dhcp-leases":
        return <DhcpLeasesSection deviceId={device.id} refreshKey={refreshKey} />
      case "netwatch":
        return <NetwatchSection deviceId={device.id} refreshKey={refreshKey} />
      case "interface-lists":
        return <InterfaceListsSection deviceId={device.id} refreshKey={refreshKey} />
      case "radius":
        return <RadiusSection deviceId={device.id} refreshKey={refreshKey} />
      // Switch sections
      case "switch-overview":
        return <SwitchOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "switch-chip":
      case "switch-port":
      case "switch-vlan":
        return <SwitchSection deviceId={device.id} refreshKey={refreshKey} />
      // PPPoE Server
      case "pppoe-server":
        return <PppoeServerSection deviceId={device.id} refreshKey={refreshKey} />
      // VRRP
      case "vrrp":
        return <VrrpSection deviceId={device.id} refreshKey={refreshKey} />
      // Layer7
      case "layer7":
        return <Layer7Section deviceId={device.id} refreshKey={refreshKey} />
      // Tools
      case "traffic-flow":
        return <TrafficFlowSection deviceId={device.id} refreshKey={refreshKey} />
      case "email":
        return <EmailSection deviceId={device.id} refreshKey={refreshKey} />
      case "sms":
        return <SmsSection deviceId={device.id} refreshKey={refreshKey} />
      // MPLS
      case "mpls":
        return <MplsSection deviceId={device.id} refreshKey={refreshKey} />
      // Hardware specific
      case "gps":
        return <GpsSection deviceId={device.id} refreshKey={refreshKey} />
      case "poe":
        return <PoeSection deviceId={device.id} refreshKey={refreshKey} />
      case "leds":
        return <LedsSection deviceId={device.id} refreshKey={refreshKey} />
      case "lcd":
        return <LcdSection deviceId={device.id} refreshKey={refreshKey} />
      case "ups":
        return <UpsSection deviceId={device.id} refreshKey={refreshKey} />
      // Special features
      case "kid-control":
        return <KidControlSection deviceId={device.id} refreshKey={refreshKey} />
      case "zerotier":
        return <ZerotierSection deviceId={device.id} refreshKey={refreshKey} />
      case "iot":
        return <IotSection deviceId={device.id} refreshKey={refreshKey} />
      // IP/Network - New sections
      case "ip-pools":
        return <IpPoolsSection deviceId={device.id} refreshKey={refreshKey} />
      case "dhcp-networks":
        return <DhcpNetworksSection deviceId={device.id} refreshKey={refreshKey} />
      case "cloud":
        return <CloudSection deviceId={device.id} refreshKey={refreshKey} />
      case "firewall-raw":
        return <FirewallRawSection deviceId={device.id} refreshKey={refreshKey} />
      // PPP/VPN - New sections
      case "ppp-secrets":
        return <PppSecretsSection deviceId={device.id} refreshKey={refreshKey} />
      case "ppp-profiles":
        return <PppProfilesSection deviceId={device.id} refreshKey={refreshKey} />
      // Routing - New sections
      case "bfd":
        return <BfdSection deviceId={device.id} refreshKey={refreshKey} />
      case "igmp-proxy":
        return <IgmpProxySection deviceId={device.id} refreshKey={refreshKey} />
      case "pim":
        return <PimSection deviceId={device.id} refreshKey={refreshKey} />
      // Hotspot - Overview and sections
      case "hotspot-overview":
        return <HotspotOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "hotspot-users":
        return <HotspotUsersSection deviceId={device.id} refreshKey={refreshKey} />
      case "hotspot-active":
        return <HotspotActiveSection deviceId={device.id} refreshKey={refreshKey} />
      case "hotspot-walled-garden":
        return <HotspotWalledGardenSection deviceId={device.id} refreshKey={refreshKey} />
      // System - New sections
      case "logging":
        return <LoggingSection deviceId={device.id} refreshKey={refreshKey} />
      case "watchdog":
        return <WatchdogSection deviceId={device.id} refreshKey={refreshKey} />
      case "disk":
        return <DiskSection deviceId={device.id} refreshKey={refreshKey} />
      case "partitions":
        return <PartitionsSection deviceId={device.id} refreshKey={refreshKey} />
      case "console":
        return <ConsoleSection deviceId={device.id} refreshKey={refreshKey} />
      case "note":
        return <NoteSection deviceId={device.id} refreshKey={refreshKey} />
      // Proxy/Services - New sections
      case "web-proxy":
        return <WebProxySection deviceId={device.id} refreshKey={refreshKey} />
      case "upnp":
        return <UpnpSection deviceId={device.id} refreshKey={refreshKey} />
      case "socks":
        return <SocksSection deviceId={device.id} refreshKey={refreshKey} />
      // Tools - Overview and sections
      case "tools-overview":
        return <ToolsOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
      case "graphing":
        return <GraphingSection deviceId={device.id} refreshKey={refreshKey} />
      case "sniffer":
        return <SnifferSection deviceId={device.id} refreshKey={refreshKey} />
      case "profile":
        return <ProfileSection deviceId={device.id} refreshKey={refreshKey} />
      // Backups (rosctl managed)
      case "backups":
        return <BackupsSection deviceId={device.id} refreshKey={refreshKey} />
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

  const simpleViewAvailable = hasSimpleView(device.role)

  return (
    <StagingProvider deviceId={device.id}>
      <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
        <Header />

        <div className="h-full overflow-y-auto no-scrollbar">
          {simpleViewAvailable && viewMode === "simple" ? (
            <main className="flex flex-col gap-4 p-4 pt-14 min-h-full max-w-[1440px] mx-auto w-full">
              <DeviceHeader
                device={device}
                onEdit={() => setEditDialogOpen(true)}
                onDelete={handleDelete}
                onRefresh={handleRefresh}
                isRefreshing={isRefreshing}
                viewMode={viewMode}
                onViewModeChange={handleViewModeChange}
              />
              {simpleViewKind(device.role) === "oob" ? (
                <OobDashboard device={device} refreshKey={refreshKey} onOpenAdvanced={openAdvanced} />
              ) : simpleViewKind(device.role) === "switch" ? (
                <SwitchDashboard device={device} refreshKey={refreshKey} onOpenAdvanced={openAdvanced} />
              ) : simpleViewKind(device.role) === "router" ? (
                <RouterDashboard device={device} refreshKey={refreshKey} onOpenAdvanced={openAdvanced} />
              ) : (
                <ApDashboard device={device} refreshKey={refreshKey} onOpenAdvanced={openAdvanced} />
              )}
            </main>
          ) : (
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
                  onRefresh={handleRefresh}
                  isRefreshing={isRefreshing}
                  viewMode={simpleViewAvailable ? viewMode : undefined}
                  onViewModeChange={simpleViewAvailable ? handleViewModeChange : undefined}
                />

                <Suspense fallback={<SectionLoader />}>
                  {renderSection()}
                </Suspense>
              </div>
            </main>
          )}
        </div>

        <EditDeviceDialog
          device={device}
          open={editDialogOpen}
          onOpenChange={setEditDialogOpen}
          onDeviceUpdated={fetchDevice}
        />

        <DeviceCommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          activeSection={activeSection || "interfaces"}
          onSectionChange={setActiveSection}
          onRefresh={handleRefresh}
          onNavigateToDevices={() => router.push("/devices")}
          deviceId={String(device.id)}
        />
      </div>
    </StagingProvider>
  )
}
