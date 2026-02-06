"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { Header } from "@/components/header"
import { DeviceSidebar } from "@/components/device-sidebar"
import { DeviceHeader } from "@/components/device-header"
import { EditDeviceDialog } from "@/components/edit-device-dialog"
import { InterfacesSection } from "@/components/sections/interfaces-section"
import { InterfacesOverviewSection } from "@/components/sections/interfaces-overview-section"
import { IpAddressesSection } from "@/components/sections/ip-addresses-section"
import { IpOverviewSection } from "@/components/sections/ip-overview-section"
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
import { BridgeOverviewSection } from "@/components/sections/bridge-overview-section"
import { BridgePortsSection } from "@/components/sections/bridge-ports-section"
import { BridgeVlansSection } from "@/components/sections/bridge-vlans-section"
import { BridgeHostsSection } from "@/components/sections/bridge-hosts-section"
import { ToolsSection } from "@/components/sections/tools-section"
import { UserManagerSection } from "@/components/sections/user-manager-section"
import { QueuesSection } from "@/components/sections/queues-section"
import { TerminalSection } from "@/components/sections/terminal-section"
import { GraphsSection } from "@/components/sections/graphs-section"
import { LogsSection } from "@/components/sections/logs-section"
import { FilesSection } from "@/components/sections/files-section"
import { PackagesSection } from "@/components/sections/packages-section"
import { ServicesSection } from "@/components/sections/services-section"
import { HealthSection } from "@/components/sections/health-section"
import { CertificatesSection } from "@/components/sections/certificates-section"
import { ContainersSection } from "@/components/sections/containers-section"
import { IPv6Section } from "@/components/sections/ipv6-section"
import { HotspotSection } from "@/components/sections/hotspot-section"
import { WireGuardSection } from "@/components/sections/wireguard-section"
import { CapsManSection } from "@/components/sections/capsman-section"
import { PPPSection } from "@/components/sections/ppp-section"
import { FirewallNatSection } from "@/components/sections/firewall-nat-section"
import { FirewallOverviewSection } from "@/components/sections/firewall-overview-section"
import { FirewallMangleSection } from "@/components/sections/firewall-mangle-section"
import { FirewallConnectionsSection } from "@/components/sections/firewall-connections-section"
import { FirewallAddressListsSection } from "@/components/sections/firewall-address-lists-section"
import { VlansSection } from "@/components/sections/vlans-section"
import { BondingSection } from "@/components/sections/bonding-section"
import { TunnelsSection } from "@/components/sections/tunnels-section"
import { L2tpSection } from "@/components/sections/l2tp-section"
import { SstpSection } from "@/components/sections/sstp-section"
import { OpenVpnSection } from "@/components/sections/openvpn-section"
import { IpsecSection } from "@/components/sections/ipsec-section"
import { RoutingSection } from "@/components/sections/routing-section"
import { RoutingOverviewSection } from "@/components/sections/routing-overview-section"
import { VpnOverviewSection } from "@/components/sections/vpn-overview-section"
import { ToolsOverviewSection } from "@/components/sections/tools-overview-section"
import { SwitchOverviewSection } from "@/components/sections/switch-overview-section"
import { HotspotOverviewSection } from "@/components/sections/hotspot-overview-section"
import { SystemNtpSection } from "@/components/sections/system-ntp-section"
import { SystemClockSection } from "@/components/sections/system-clock-section"
import { SystemRouterboardSection } from "@/components/sections/system-routerboard-section"
import { SystemLicenseSection } from "@/components/sections/system-license-section"
import { SystemHistorySection } from "@/components/sections/system-history-section"
import { SnmpSection } from "@/components/sections/snmp-section"
import { DhcpLeasesSection } from "@/components/sections/dhcp-leases-section"
import { NetwatchSection } from "@/components/sections/netwatch-section"
import { InterfaceListsSection } from "@/components/sections/interface-lists-section"
import { RadiusSection } from "@/components/sections/radius-section"
import { SwitchSection } from "@/components/sections/switch-section"
import { PppoeServerSection } from "@/components/sections/pppoe-server-section"
import { VrrpSection } from "@/components/sections/vrrp-section"
import { Layer7Section } from "@/components/sections/layer7-section"
import { TrafficFlowSection } from "@/components/sections/traffic-flow-section"
import { EmailSection } from "@/components/sections/email-section"
import { MplsSection } from "@/components/sections/mpls-section"
import { GpsSection } from "@/components/sections/gps-section"
import { SmsSection } from "@/components/sections/sms-section"
import { PoeSection } from "@/components/sections/poe-section"
import { LedsSection } from "@/components/sections/leds-section"
import { LcdSection } from "@/components/sections/lcd-section"
import { UpsSection } from "@/components/sections/ups-section"
import { KidControlSection } from "@/components/sections/kid-control-section"
import { ZerotierSection } from "@/components/sections/zerotier-section"
import { IotSection } from "@/components/sections/iot-section"
import { IpPoolsSection } from "@/components/sections/ip-pools-section"
import { PppSecretsSection } from "@/components/sections/ppp-secrets-section"
import { PppProfilesSection } from "@/components/sections/ppp-profiles-section"
import { DhcpNetworksSection } from "@/components/sections/dhcp-networks-section"
import { FirewallRawSection } from "@/components/sections/firewall-raw-section"
import { CloudSection } from "@/components/sections/cloud-section"
import { LoggingSection } from "@/components/sections/logging-section"
import { WatchdogSection } from "@/components/sections/watchdog-section"
import { DiskSection } from "@/components/sections/disk-section"
import { PartitionsSection } from "@/components/sections/partitions-section"
import { ConsoleSection } from "@/components/sections/console-section"
import { NoteSection } from "@/components/sections/note-section"
import { BfdSection } from "@/components/sections/bfd-section"
import { IgmpProxySection } from "@/components/sections/igmp-proxy-section"
import { PimSection } from "@/components/sections/pim-section"
import { HotspotWalledGardenSection } from "@/components/sections/hotspot-walled-garden-section"
import { HotspotUsersSection } from "@/components/sections/hotspot-users-section"
import { HotspotActiveSection } from "@/components/sections/hotspot-active-section"
import { WebProxySection } from "@/components/sections/web-proxy-section"
import { UpnpSection } from "@/components/sections/upnp-section"
import { SocksSection } from "@/components/sections/socks-section"
import { GraphingSection } from "@/components/sections/graphing-section"
import { SnifferSection } from "@/components/sections/sniffer-section"
import { ProfileSection } from "@/components/sections/profile-section"
import { SystemOverviewSection } from "@/components/sections/system-overview-section"
import { BackupsSection } from "@/components/sections/backups-section"
import { FlowsOverviewSection } from "@/components/sections/flows-overview-section"
import { MacTraceSection } from "@/components/sections/flows/mac-trace-section"
import { Terminal } from "@/components/terminal"
import { DeviceCommandPalette } from "@/components/device-command-palette"
import { api, Device } from "@/lib/api"
import { useAuth } from "@/contexts/auth-context"
import { StagingProvider } from "@/contexts/staging-context"
import { Loader2, Terminal as TerminalIcon, ShieldX } from "lucide-react"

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

    // Poll every 5 seconds
    statusPollInterval.current = setInterval(pollStatus, 5000)

    return () => {
      if (statusPollInterval.current) {
        clearInterval(statusPollInterval.current)
      }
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
      case "flows-overview":
        return <FlowsOverviewSection deviceId={device.id} onNavigate={setActiveSection} />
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

  return (
    <StagingProvider deviceId={device.id}>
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
                onRefresh={handleRefresh}
                isRefreshing={isRefreshing}
              />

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
