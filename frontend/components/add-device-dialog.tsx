"use client"

import { useState, useEffect } from "react"
import { Loader2, CheckCircle2, Terminal, Copy, Check, ExternalLink, AlertCircle } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { api, DeviceCreate, EnrollmentKey, PublicSettings } from "@/lib/api"
import Link from "next/link"

interface AddDeviceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeviceAdded?: () => void
}

type TabType = "direct" | "mqtt"

export function AddDeviceDialog({ open, onOpenChange, onDeviceAdded }: AddDeviceDialogProps) {
  const [activeTab, setActiveTab] = useState<TabType>("direct")
  const [loading, setLoading] = useState(false)
  const [testing, setTesting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; identity?: string } | null>(null)

  // Direct mode form state
  const [host, setHost] = useState("")
  const [apiPort, setApiPort] = useState("8728")
  const [apiSsl, setApiSsl] = useState(false)
  const [apiUser, setApiUser] = useState("")
  const [apiPassword, setApiPassword] = useState("")
  const [enableTerminal, setEnableTerminal] = useState(false)
  const [sshPort, setSshPort] = useState("22")
  const [sshUser, setSshUser] = useState("")
  const [sshPassword, setSshPassword] = useState("")
  const [name, setName] = useState("")
  const [group, setGroup] = useState("")

  // MQTT mode state
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [enrollmentKeys, setEnrollmentKeys] = useState<EnrollmentKey[]>([])
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [loadingMqtt, setLoadingMqtt] = useState(false)

  // Load MQTT settings and enrollment keys when tab changes to mqtt
  useEffect(() => {
    if (activeTab === "mqtt" && open) {
      setLoadingMqtt(true)
      Promise.all([
        api.getPublicSettings(),
        api.getEnrollmentKeys(),
      ])
        .then(([settingsData, keysData]) => {
          setSettings(settingsData)
          setEnrollmentKeys(keysData)
          if (keysData.length > 0 && !selectedKeyId) {
            setSelectedKeyId(keysData[0].id)
          }
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Failed to load settings")
        })
        .finally(() => {
          setLoadingMqtt(false)
        })
    }
  }, [activeTab, open, selectedKeyId])

  const resetForm = () => {
    setHost("")
    setApiPort("8728")
    setApiSsl(false)
    setApiUser("")
    setApiPassword("")
    setEnableTerminal(false)
    setSshPort("22")
    setSshUser("")
    setSshPassword("")
    setName("")
    setGroup("")
    setError(null)
    setTestResult(null)
    setCopied(false)
  }

  const handleClose = () => {
    resetForm()
    onOpenChange(false)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      // Validate required fields
      if (!host.trim()) {
        throw new Error("Host/IP is required")
      }
      if (!apiUser.trim()) {
        throw new Error("Username is required")
      }
      if (enableTerminal && !sshPassword && !apiPassword) {
        throw new Error("Password is required when SSH Terminal is enabled")
      }

      // If terminal is enabled, use SSH password if provided, otherwise fall back to API password
      const effectiveSshPassword = enableTerminal
        ? (sshPassword || apiPassword || undefined)
        : undefined

      const deviceData: DeviceCreate = {
        host: host.trim(),
        api_port: parseInt(apiPort) || 8728,
        api_ssl: apiSsl,
        api_user: apiUser.trim(),
        api_password: apiPassword || undefined,
        ssh_port: enableTerminal ? (parseInt(sshPort) || 22) : undefined,
        ssh_user: enableTerminal ? (sshUser.trim() || undefined) : undefined,
        ssh_password: effectiveSshPassword,
        name: name.trim() || undefined,
        group: group.trim() || undefined,
      }

      const device = await api.createDevice(deviceData)

      // Auto-test connection after adding
      setTesting(true)
      setLoading(false)

      try {
        const result = await api.testDeviceConnection(device.id)
        setTestResult(result)

        // Wait a moment to show success, then close
        if (result.success) {
          setTimeout(() => {
            handleClose()
            onDeviceAdded?.()
          }, 1500)
        } else {
          // Still close and refresh, device was added even if test failed
          onDeviceAdded?.()
        }
      } catch {
        // Test failed but device was added
        setTestResult({ success: false, message: "Connection test failed" })
        onDeviceAdded?.()
      } finally {
        setTesting(false)
      }
      return
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add device")
    } finally {
      setLoading(false)
    }
  }

  const selectedKey = enrollmentKeys.find(k => k.id === selectedKeyId)
  const brokerHost = settings?.mqtt_public_host || ""
  const brokerPort = settings?.mqtt_public_port || "1883"

  const generateScript = () => {
    if (!selectedKey || !brokerHost) return ""

    // Use the broker host for API URL since backend runs on same server
    const apiUrl = `http://${brokerHost}:8000`

    return `# rosctl Agent Setup Script - Paste into RouterOS terminal
# Requires: RouterOS 7.x with IoT package installed

# === CONFIGURATION ===
:global rosctlBroker "${brokerHost}"
:global rosctlBrokerPort ${brokerPort}
:global rosctlApiUrl "${apiUrl}"
:global rosctlEnrollmentKey "${selectedKey.key}"
:global rosctlOrgId "default"
:global rosctlAdopted false
:global rosctlDeviceToken ""

# === GET DEVICE INFO ===
:global rosctlSerial
:do { :set rosctlSerial [/system routerboard get serial-number] } on-error={ :set rosctlSerial [/system identity get name] }
:if ([:len \$rosctlSerial] = 0) do={ :set rosctlSerial [/system identity get name] }
:put ("Setting up rosctl agent for: " . \$rosctlSerial)

# === CLEANUP OLD INSTALLATION ===
:do { /iot mqtt brokers remove [find name="rosctl"] } on-error={}
:do { /iot mqtt subscriptions remove [find broker="rosctl"] } on-error={}
:do { /system scheduler remove [find name~"rosctl"] } on-error={}
:do { /system script remove [find name~"rosctl"] } on-error={}

# === SETUP MQTT BROKER ===
/iot mqtt brokers add name="rosctl" address=\$rosctlBroker port=\$rosctlBrokerPort client-id=("rosctl-" . \$rosctlSerial) auto-connect=yes keep-alive=30
:put "Connecting to MQTT broker..."
:delay 3s

# === CREATE FETCH DATA FUNCTION (for on-demand data retrieval) ===
:global rosctlFetchData do={
  :local resource \$1
  :local json "["
  :local first true
  :if (\$resource = "/interface") do={
    :foreach i in=[/interface find] do={
      :local name [/interface get \$i name]
      :local type [/interface get \$i type]
      :local running [/interface get \$i running]
      :local disabled [/interface get \$i disabled]
      :local mac ""
      :do { :set mac [/interface get \$i mac-address] } on-error={}
      :local mtu ""
      :do { :set mtu [/interface get \$i mtu] } on-error={}
      :local runStr "false"; :if (\$running) do={ :set runStr "true" }
      :local disStr "false"; :if (\$disabled) do={ :set disStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"name\\":\\"" . \$name . "\\",\\"type\\":\\"" . \$type . "\\",\\"running\\":" . \$runStr . ",\\"disabled\\":" . \$disStr . ",\\"mac_address\\":\\"" . \$mac . "\\",\\"mtu\\":\\"" . \$mtu . "\\"}")
      :set first false
    }
  }
  :if (\$resource = "/ip/address") do={
    :foreach i in=[/ip address find] do={
      :local addr [/ip address get \$i address]
      :local iface [/ip address get \$i interface]
      :local network [/ip address get \$i network]
      :local disabled [/ip address get \$i disabled]
      :local disStr "false"; :if (\$disabled) do={ :set disStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"address\\":\\"" . \$addr . "\\",\\"interface\\":\\"" . \$iface . "\\",\\"network\\":\\"" . \$network . "\\",\\"disabled\\":" . \$disStr . "}")
      :set first false
    }
  }
  :if (\$resource = "/ip/route") do={
    :foreach i in=[/ip route find] do={
      :local dst [/ip route get \$i dst-address]
      :local gw ""
      :do { :set gw [/ip route get \$i gateway] } on-error={}
      :local dist [/ip route get \$i distance]
      :local active [/ip route get \$i active]
      :local actStr "false"; :if (\$active) do={ :set actStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"dst-address\\":\\"" . \$dst . "\\",\\"gateway\\":\\"" . \$gw . "\\",\\"distance\\":" . \$dist . ",\\"active\\":" . \$actStr . "}")
      :set first false
    }
  }
  :if (\$resource = "/ip/arp") do={
    :foreach i in=[/ip arp find] do={
      :local addr [/ip arp get \$i address]
      :local mac [/ip arp get \$i mac-address]
      :local iface [/ip arp get \$i interface]
      :local complete [/ip arp get \$i complete]
      :local compStr "false"; :if (\$complete) do={ :set compStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"address\\":\\"" . \$addr . "\\",\\"mac-address\\":\\"" . \$mac . "\\",\\"interface\\":\\"" . \$iface . "\\",\\"complete\\":" . \$compStr . "}")
      :set first false
    }
  }
  :if (\$resource = "/ip/firewall/filter") do={
    :foreach i in=[/ip firewall filter find] do={
      :local chain [/ip firewall filter get \$i chain]
      :local action [/ip firewall filter get \$i action]
      :local disabled [/ip firewall filter get \$i disabled]
      :local srcAddr ""
      :local dstAddr ""
      :local proto ""
      :local comment ""
      :do { :set srcAddr [/ip firewall filter get \$i src-address] } on-error={}
      :do { :set dstAddr [/ip firewall filter get \$i dst-address] } on-error={}
      :do { :set proto [/ip firewall filter get \$i protocol] } on-error={}
      :do { :set comment [/ip firewall filter get \$i comment] } on-error={}
      :local disStr "false"; :if (\$disabled) do={ :set disStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"chain\\":\\"" . \$chain . "\\",\\"action\\":\\"" . \$action . "\\",\\"disabled\\":" . \$disStr . ",\\"src-address\\":\\"" . \$srcAddr . "\\",\\"dst-address\\":\\"" . \$dstAddr . "\\",\\"protocol\\":\\"" . \$proto . "\\",\\"comment\\":\\"" . \$comment . "\\"}")
      :set first false
    }
  }
  :if (\$resource = "/ip/firewall/nat") do={
    :foreach i in=[/ip firewall nat find] do={
      :local chain [/ip firewall nat get \$i chain]
      :local action [/ip firewall nat get \$i action]
      :local disabled [/ip firewall nat get \$i disabled]
      :local srcAddr ""
      :local dstAddr ""
      :local proto ""
      :local comment ""
      :do { :set srcAddr [/ip firewall nat get \$i src-address] } on-error={}
      :do { :set dstAddr [/ip firewall nat get \$i dst-address] } on-error={}
      :do { :set proto [/ip firewall nat get \$i protocol] } on-error={}
      :do { :set comment [/ip firewall nat get \$i comment] } on-error={}
      :local disStr "false"; :if (\$disabled) do={ :set disStr "true" }
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"chain\\":\\"" . \$chain . "\\",\\"action\\":\\"" . \$action . "\\",\\"disabled\\":" . \$disStr . ",\\"src-address\\":\\"" . \$srcAddr . "\\",\\"dst-address\\":\\"" . \$dstAddr . "\\",\\"protocol\\":\\"" . \$proto . "\\",\\"comment\\":\\"" . \$comment . "\\"}")
      :set first false
    }
  }
  :if (\$resource = "/ip/dhcp-server/lease") do={
    :foreach i in=[/ip dhcp-server lease find] do={
      :local addr [/ip dhcp-server lease get \$i address]
      :local mac [/ip dhcp-server lease get \$i mac-address]
      :local server [/ip dhcp-server lease get \$i server]
      :local status [/ip dhcp-server lease get \$i status]
      :local hostname ""
      :do { :set hostname [/ip dhcp-server lease get \$i host-name] } on-error={}
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"address\\":\\"" . \$addr . "\\",\\"mac-address\\":\\"" . \$mac . "\\",\\"server\\":\\"" . \$server . "\\",\\"status\\":\\"" . \$status . "\\",\\"host-name\\":\\"" . \$hostname . "\\"}")
      :set first false
    }
  }
  :if (\$resource = "/ip/neighbor") do={
    :foreach i in=[/ip neighbor find] do={
      :local iface [/ip neighbor get \$i interface]
      :local addr ""
      :local mac ""
      :local ident ""
      :local platform ""
      :do { :set addr [/ip neighbor get \$i address] } on-error={}
      :do { :set mac [/ip neighbor get \$i mac-address] } on-error={}
      :do { :set ident [/ip neighbor get \$i identity] } on-error={}
      :do { :set platform [/ip neighbor get \$i platform] } on-error={}
      :if (!\$first) do={ :set json (\$json . ",") }
      :set json (\$json . "{\\"interface\\":\\"" . \$iface . "\\",\\"address\\":\\"" . \$addr . "\\",\\"mac-address\\":\\"" . \$mac . "\\",\\"identity\\":\\"" . \$ident . "\\",\\"platform\\":\\"" . \$platform . "\\"}")
      :set first false
    }
  }
  :set json (\$json . "]")
  :return \$json
}

# === CREATE HEARTBEAT SCRIPT (with rich telemetry) ===
/system script add name="rosctl-heartbeat" source={
:global rosctlSerial
:global rosctlOrgId
:global rosctlAdopted
:global rosctlFetchData
:if (\$rosctlAdopted != true) do={ :return }
:local identity [/system identity get name]
:local board [/system resource get board-name]
:local version [/system resource get version]
:local arch [/system resource get architecture-name]
:local uptime [/system resource get uptime]
:local cpuLoad [/system resource get cpu-load]
:local freeMem [/system resource get free-memory]
:local totalMem [/system resource get total-memory]
# Build interface summary
:local ifaceJson "["
:local ifFirst true
:foreach i in=[/interface find] do={
  :local name [/interface get \$i name]
  :local type [/interface get \$i type]
  :local running [/interface get \$i running]
  :local runStr "false"; :if (\$running) do={ :set runStr "true" }
  :if (!\$ifFirst) do={ :set ifaceJson (\$ifaceJson . ",") }
  :set ifaceJson (\$ifaceJson . "{\\"name\\":\\"" . \$name . "\\",\\"type\\":\\"" . \$type . "\\",\\"running\\":" . \$runStr . "}")
  :set ifFirst false
}
:set ifaceJson (\$ifaceJson . "]")
# Build IP summary
:local ipJson "["
:local ipFirst true
:foreach i in=[/ip address find] do={
  :local addr [/ip address get \$i address]
  :local iface [/ip address get \$i interface]
  :if (!\$ipFirst) do={ :set ipJson (\$ipJson . ",") }
  :set ipJson (\$ipJson . "{\\"address\\":\\"" . \$addr . "\\",\\"interface\\":\\"" . \$iface . "\\"}")
  :set ipFirst false
}
:set ipJson (\$ipJson . "]")
# Count routes and firewall rules
:local routeCount [:len [/ip route find]]
:local fwFilterCount [:len [/ip firewall filter find]]
:local fwNatCount [:len [/ip firewall nat find]]
:local dhcpLeaseCount 0
:do { :set dhcpLeaseCount [:len [/ip dhcp-server lease find]] } on-error={}
:local topic ("rosctl/" . \$rosctlOrgId . "/devices/" . \$rosctlSerial . "/status")
:local payload ("{\\"type\\":\\"heartbeat\\",\\"system\\":{\\"serial\\":\\"" . \$rosctlSerial . "\\",\\"identity\\":\\"" . \$identity . "\\",\\"board\\":\\"" . \$board . "\\",\\"version\\":\\"" . \$version . "\\",\\"architecture\\":\\"" . \$arch . "\\",\\"uptime\\":\\"" . \$uptime . "\\",\\"cpu_load\\":" . \$cpuLoad . ",\\"memory_free\\":" . \$freeMem . ",\\"memory_total\\":" . \$totalMem . ",\\"interfaces\\":" . \$ifaceJson . ",\\"ip_addresses\\":" . \$ipJson . ",\\"route_count\\":" . \$routeCount . ",\\"firewall_filter_count\\":" . \$fwFilterCount . ",\\"firewall_nat_count\\":" . \$fwNatCount . ",\\"dhcp_lease_count\\":" . \$dhcpLeaseCount . "}}")
/iot mqtt publish broker="rosctl" topic=\$topic message=\$payload qos=0
}

# === CREATE COMMAND POLL SCRIPT (HTTP with fetch support) ===
/system script add name="rosctl-poll" source={
:global rosctlSerial
:global rosctlOrgId
:global rosctlApiUrl
:global rosctlAdopted
:global rosctlDeviceToken
:global rosctlFetchData
:if (\$rosctlAdopted != true) do={ :return }
:local url (\$rosctlApiUrl . "/api/v1/agent/poll/" . \$rosctlSerial)
:if ([:len \$rosctlDeviceToken] > 0) do={ :set url (\$url . "?token=" . \$rosctlDeviceToken) }
:local result ""
:do {
  :set result ([/tool fetch url=\$url mode=http output=user as-value]->"data")
} on-error={ :return }
:if ([:len \$result] > 0 && [:find \$result "|"] > 0) do={
  :local p1 [:find \$result "|"]
  :local cmdId [:pick \$result 0 \$p1]
  :local rest [:pick \$result (\$p1+1) [:len \$result]]
  :local p2 [:find \$rest "|"]
  :local cmdType [:pick \$rest 0 \$p2]
  :local cmd [:pick \$rest (\$p2+1) [:len \$rest]]
  :local output ""
  :local success true
  :local respTopic ("rosctl/" . \$rosctlOrgId . "/devices/" . \$rosctlSerial . "/responses")
  # Handle fetch commands (return JSON data)
  :if (\$cmdType = "fetch") do={
    :do {
      :set output [\$rosctlFetchData \$cmd]
    } on-error={
      :set success false
      :set output "[]"
    }
    :local resp ("{\\"id\\":\\"" . \$cmdId . "\\",\\"success\\":" . \$success . ",\\"output\\":" . \$output . "}")
    /iot mqtt publish broker="rosctl" topic=\$respTopic message=\$resp qos=1
    :return
  }
  # Handle exec commands (run CLI commands)
  :do {
    :set output [:execute script=\$cmd as-string]
  } on-error={
    :set success false
    :set output "Command execution failed"
  }
  :local succStr "true"; :if (!\$success) do={ :set succStr "false" }
  :local resp ("{\\"id\\":\\"" . \$cmdId . "\\",\\"success\\":" . \$succStr . ",\\"output\\":\\"\\"}")
  /iot mqtt publish broker="rosctl" topic=\$respTopic message=\$resp qos=1
}
}

# === SETUP SCHEDULERS ===
/system scheduler add name="rosctl-heartbeat" interval=10s on-event="/system script run rosctl-heartbeat" start-time=startup
/system scheduler add name="rosctl-poll" interval=3s on-event="/system script run rosctl-poll" start-time=startup

# === SEND REGISTRATION ===
:global rosctlIdentity [/system identity get name]
:global rosctlBoard [/system resource get board-name]
:global rosctlVersion [/system resource get version]
:global rosctlArch [/system resource get architecture-name]
/iot mqtt publish broker="rosctl" topic=("rosctl/" . \$rosctlOrgId . "/pending/" . \$rosctlSerial) message=("{\\"enrollment_key\\":\\"" . \$rosctlEnrollmentKey . "\\",\\"system\\":{\\"serial\\":\\"" . \$rosctlSerial . "\\",\\"identity\\":\\"" . \$rosctlIdentity . "\\",\\"board\\":\\"" . \$rosctlBoard . "\\",\\"version\\":\\"" . \$rosctlVersion . "\\",\\"architecture\\":\\"" . \$rosctlArch . "\\"}}") qos=1

# === SUBSCRIBE TO ADOPTION ===
/iot mqtt subscriptions add broker="rosctl" topic=("rosctl/" . \$rosctlOrgId . "/devices/" . \$rosctlSerial . "/adoption") qos=1 on-message={
:global rosctlAdopted
:global rosctlDeviceToken
:set rosctlAdopted true
:if ([:find \$payload "device_token"] > 0) do={
  :local s ([:find \$payload "device_token"] + 15)
  :local e [:find \$payload "\\"" \$s]
  :set rosctlDeviceToken [:pick \$payload \$s \$e]
}
:log info "rosctl: Device adopted!"
}

:put "=== rosctl Agent Installed ==="
:put ("Serial: " . \$rosctlSerial)
:put ("Identity: " . \$rosctlIdentity)
:put "Heartbeat: every 10s (MQTT with full telemetry)"
:put "Command Poll: every 3s (HTTP with fetch support)"
:put "Supported fetch: interfaces, IP addresses, routes, ARP, firewall, NAT, DHCP leases, neighbors"
:put "Go to Enrollment page to adopt this device."
`
  }

  const handleCopy = async () => {
    const script = generateScript()
    if (script) {
      await navigator.clipboard.writeText(script)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-[#0D0D0D] border-[#333] sm:max-w-[500px] max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-white">Add Device</DialogTitle>
          <DialogDescription className="text-gray-400">
            Add a new RouterOS device to manage.
          </DialogDescription>
        </DialogHeader>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-[#1A1A1A] rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab("direct")}
            className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              activeTab === "direct"
                ? "bg-foreground/20 text-foreground"
                : "text-gray-400 hover:text-white"
            }`}
          >
            Direct API
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("mqtt")}
            className={`flex-1 px-4 py-2 text-sm font-medium rounded-md transition-colors ${
              activeTab === "mqtt"
                ? "bg-foreground/20 text-foreground"
                : "text-gray-400 hover:text-white"
            }`}
          >
            via MQTT
          </button>
        </div>

        {activeTab === "direct" ? (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="grid gap-4 py-4 overflow-y-auto pr-2">
              {/* Host/IP */}
              <div className="grid gap-2">
                <Label htmlFor="host" className="text-white">
                  Host / IP Address <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="host"
                  placeholder="192.168.1.1 or router.example.com"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
              </div>

              {/* API Port and SSL */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="apiPort" className="text-white">
                    API Port
                  </Label>
                  <Input
                    id="apiPort"
                    type="number"
                    placeholder="8728"
                    value={apiPort}
                    onChange={(e) => setApiPort(e.target.value)}
                    className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                    disabled={loading}
                  />
                </div>
                <div className="grid gap-2">
                  <Label className="text-white">SSL</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setApiSsl(!apiSsl)
                      setApiPort(apiSsl ? "8728" : "8729")
                    }}
                    className={`h-10 px-4 rounded-md border transition-colors ${
                      apiSsl
                        ? "bg-foreground/20 border-foreground text-foreground"
                        : "bg-[#1A1A1A] border-[#333] text-gray-400"
                    }`}
                    disabled={loading}
                  >
                    {apiSsl ? "SSL Enabled" : "SSL Disabled"}
                  </button>
                </div>
              </div>
              <p className="text-xs text-gray-500 -mt-2">Default: 8728 (non-SSL) or 8729 (SSL)</p>

              {/* Username */}
              <div className="grid gap-2">
                <Label htmlFor="apiUser" className="text-white">
                  API Username <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="apiUser"
                  placeholder="admin"
                  value={apiUser}
                  onChange={(e) => setApiUser(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
              </div>

              {/* Password */}
              <div className="grid gap-2">
                <Label htmlFor="apiPassword" className="text-white">
                  API Password
                </Label>
                <Input
                  id="apiPassword"
                  type="password"
                  placeholder="Enter password"
                  value={apiPassword}
                  onChange={(e) => setApiPassword(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
              </div>

              {/* Enable Terminal Toggle */}
              <div className="grid gap-2 pt-2 border-t border-[#333]">
                <button
                  type="button"
                  onClick={() => setEnableTerminal(!enableTerminal)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                    enableTerminal
                      ? "bg-foreground/10 border-foreground text-foreground"
                      : "bg-[#1A1A1A] border-[#333] text-gray-400 hover:border-[#444]"
                  }`}
                  disabled={loading}
                >
                  <Terminal className="h-5 w-5" />
                  <div className="flex-1 text-left">
                    <div className="font-medium">Enable SSH Terminal</div>
                    <div className="text-xs opacity-70">Allow full terminal access via SSH</div>
                  </div>
                  <div className={`w-10 h-6 rounded-full transition-colors ${enableTerminal ? "bg-foreground" : "bg-[#333]"}`}>
                    <div className={`w-5 h-5 rounded-full bg-white mt-0.5 transition-transform ${enableTerminal ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                  </div>
                </button>
              </div>

              {/* SSH Settings (shown when terminal enabled) */}
              {enableTerminal && (
                <div className="grid gap-4 p-4 bg-[#1A1A1A]/50 rounded-lg border border-[#333]">
                  <div className="grid gap-2">
                    <Label htmlFor="sshUser" className="text-white">
                      SSH Username
                    </Label>
                    <Input
                      id="sshUser"
                      placeholder="Leave empty to use API username"
                      value={sshUser}
                      onChange={(e) => setSshUser(e.target.value)}
                      className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                      disabled={loading}
                    />
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="sshPassword" className="text-white">
                      SSH Password
                    </Label>
                    <Input
                      id="sshPassword"
                      type="password"
                      placeholder="Leave empty to use API password"
                      value={sshPassword}
                      onChange={(e) => setSshPassword(e.target.value)}
                      className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                      disabled={loading}
                    />
                  </div>

                  <div className="grid gap-2">
                    <Label htmlFor="sshPort" className="text-white">
                      SSH Port
                    </Label>
                    <Input
                      id="sshPort"
                      type="number"
                      placeholder="22"
                      value={sshPort}
                      onChange={(e) => setSshPort(e.target.value)}
                      className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                      disabled={loading}
                    />
                  </div>
                </div>
              )}

              {/* Device Name (optional) */}
              <div className="grid gap-2">
                <Label htmlFor="name" className="text-white">
                  Device Name
                </Label>
                <Input
                  id="name"
                  placeholder="e.g., Core Router 1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
                <p className="text-xs text-gray-500">Optional display name</p>
              </div>

              {/* Group (optional) */}
              <div className="grid gap-2">
                <Label htmlFor="group" className="text-white">
                  Group
                </Label>
                <Input
                  id="group"
                  placeholder="e.g., Production"
                  value={group}
                  onChange={(e) => setGroup(e.target.value)}
                  className="bg-[#1A1A1A] border-[#333] text-white placeholder:text-gray-500"
                  disabled={loading}
                />
                <p className="text-xs text-gray-500">Optional group for organization</p>
              </div>

              {/* Error message */}
              {error && (
                <div className="text-red-500 text-sm bg-red-500/10 p-3 rounded-lg">
                  {error}
                </div>
              )}

              {/* Test result */}
              {testResult && (
                <div
                  className={`text-sm p-3 rounded-lg ${
                    testResult.success
                      ? "text-green-500 bg-green-500/10"
                      : "text-yellow-500 bg-yellow-500/10"
                  }`}
                >
                  {testResult.success ? (
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Connected! Identity: {testResult.identity || "Unknown"}</span>
                    </div>
                  ) : (
                    <span>{testResult.message}</span>
                  )}
                </div>
              )}

              {/* Testing state */}
              {testing && (
                <div className="text-foreground text-sm bg-foreground/10 p-3 rounded-lg flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Testing connection...</span>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={loading || testing}
                className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
              >
                {testResult?.success ? "Close" : "Cancel"}
              </Button>
              <Button
                type="submit"
                disabled={loading || testing || testResult?.success}
                className="bg-foreground text-white hover:bg-[#00A0CC]"
              >
                {loading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding...
                  </>
                ) : testing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Testing...
                  </>
                ) : testResult?.success ? (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Added!
                  </>
                ) : (
                  "Add Device"
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          /* MQTT Tab */
          <div className="flex flex-col flex-1 overflow-hidden">
            <div className="grid gap-4 py-4 overflow-y-auto pr-2 flex-1">
              {loadingMqtt ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-foreground" />
                </div>
              ) : !brokerHost ? (
                <div className="text-center py-6">
                  <AlertCircle className="h-10 w-10 text-yellow-500 mx-auto mb-3" />
                  <p className="text-white font-medium mb-2">MQTT Broker Address Not Configured</p>
                  <p className="text-gray-400 text-sm mb-4">
                    Please configure the MQTT broker address in Settings first.
                  </p>
                  <Link
                    href="/settings"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-foreground hover:underline"
                  >
                    Go to Settings
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : enrollmentKeys.length === 0 ? (
                <div className="text-center py-6">
                  <AlertCircle className="h-10 w-10 text-yellow-500 mx-auto mb-3" />
                  <p className="text-white font-medium mb-2">No Enrollment Keys</p>
                  <p className="text-gray-400 text-sm mb-4">
                    Create an enrollment key first to register devices via MQTT.
                  </p>
                  <Link
                    href="/enrollment"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-foreground hover:underline"
                  >
                    Go to Enrollment
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <>
                  {/* Enrollment Key Selection */}
                  <div className="grid gap-2">
                    <Label className="text-white">Enrollment Key</Label>
                    <select
                      value={selectedKeyId || ""}
                      onChange={(e) => setSelectedKeyId(parseInt(e.target.value))}
                      className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#333] rounded-md text-white focus:outline-none focus:ring-2 focus:ring-foreground"
                    >
                      {enrollmentKeys.map((key) => (
                        <option key={key.id} value={key.id}>
                          {key.description || key.key.substring(0, 20) + "..."}
                          {key.max_uses ? ` (${key.uses}/${key.max_uses} uses)` : ` (${key.uses} uses)`}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Instructions */}
                  <div className="bg-[#1A1A1A]/50 rounded-lg border border-[#333] p-4">
                    <h4 className="text-white font-medium mb-2">Instructions</h4>
                    <ol className="text-sm text-gray-400 space-y-2 list-decimal list-inside">
                      <li>Make sure the <code className="text-foreground">iot</code> package is installed on your RouterOS device</li>
                      <li>Copy the script below and paste it into your RouterOS terminal</li>
                      <li>The device will appear in the <Link href="/enrollment" className="text-foreground hover:underline">Enrollment</Link> page</li>
                      <li>Click &quot;Adopt&quot; to add the device to your fleet</li>
                    </ol>
                  </div>

                  {/* Script Preview */}
                  <div className="grid gap-2">
                    <Label className="text-white">RouterOS Script</Label>
                    <div className="relative">
                      <pre className="bg-[#1A1A1A] border border-[#333] rounded-lg p-4 pr-12 text-xs text-gray-300 overflow-x-auto max-h-[200px] overflow-y-auto font-mono">
                        {generateScript()}
                      </pre>
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="absolute top-2 right-2 p-2 bg-[#333] hover:bg-[#444] text-gray-300 hover:text-white rounded-md transition-colors"
                        title="Copy to clipboard"
                      >
                        {copied ? (
                          <Check className="h-4 w-4 text-green-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Link to Enrollment */}
                  <div className="flex items-center justify-center pt-2">
                    <Link
                      href="/enrollment"
                      onClick={handleClose}
                      className="flex items-center gap-2 text-foreground hover:underline"
                    >
                      <ExternalLink className="h-4 w-4" />
                      Go to Enrollment page to adopt devices
                    </Link>
                  </div>
                </>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                className="bg-[#1A1A1A] border-[#333] text-white hover:bg-[#252525] hover:text-white"
              >
                Close
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
