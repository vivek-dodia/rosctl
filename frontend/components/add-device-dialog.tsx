"use client"

import { useState, useEffect } from "react"
import { DEVICE_ROLES } from "@/lib/device-roles"
import { Loader2, CheckCircle2, Terminal, Copy, Check, ExternalLink, AlertCircle, Download, Activity } from "lucide-react"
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { api, DeviceCreate, EnrollmentKey, PublicSettings, CredentialSet, Site } from "@/lib/api"
import Link from "next/link"

interface AddDeviceDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDeviceAdded?: () => void
}

type TabType = "direct" | "mqtt" | "container"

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
  const [location, setLocation] = useState("")
  const [selectedSiteId, setSelectedSiteId] = useState<number | null>(null)
  const [selectedRole, setSelectedRole] = useState<string>("auto")
  const [sites, setSites] = useState<Site[]>([])
  const [sitesLoaded, setSitesLoaded] = useState(false)

  // SNMP monitoring state
  const [enableSnmp, setEnableSnmp] = useState(false)
  const [snmpUseCustom, setSnmpUseCustom] = useState(false)
  const [snmpVersion, setSnmpVersion] = useState("v2c")
  const [snmpCommunity, setSnmpCommunity] = useState("")
  const [snmpPort, setSnmpPort] = useState("161")

  // MQTT mode state
  const [settings, setSettings] = useState<PublicSettings | null>(null)
  const [enrollmentKeys, setEnrollmentKeys] = useState<EnrollmentKey[]>([])
  const [selectedKeyId, setSelectedKeyId] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [mqttDataLoaded, setMqttDataLoaded] = useState(false)

  // Credential sets state (for Direct mode)
  const [apiCredentialSets, setApiCredentialSets] = useState<CredentialSet[]>([])
  const [sshCredentialSets, setSshCredentialSets] = useState<CredentialSet[]>([])
  const [selectedApiCredentialId, setSelectedApiCredentialId] = useState<number | null>(null)
  const [selectedSshCredentialId, setSelectedSshCredentialId] = useState<number | null>(null)
  const [credentialsLoaded, setCredentialsLoaded] = useState(false)

  // Load settings when switching to MQTT or Container tab
  useEffect(() => {
    if (open && (activeTab === "mqtt" || activeTab === "container") && !mqttDataLoaded) {
      Promise.all([
        api.getPublicSettings(),
        api.getEnrollmentKeys(),
      ])
        .then(([settingsData, keysData]) => {
          setSettings(settingsData)
          setEnrollmentKeys(keysData)
          if (keysData.length > 0) {
            setSelectedKeyId(keysData[0].id)
          }
          setMqttDataLoaded(true)
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Failed to load settings")
          setMqttDataLoaded(true)
        })
    }
  }, [open, activeTab, mqttDataLoaded])

  // Load credential sets when dialog opens in Direct mode
  useEffect(() => {
    if (open && activeTab === "direct" && !credentialsLoaded) {
      Promise.all([
        api.getCredentialSets("api"),
        api.getCredentialSets("ssh"),
      ])
        .then(([apiCreds, sshCreds]) => {
          setApiCredentialSets(apiCreds.credentials)
          setSshCredentialSets(sshCreds.credentials)
          setCredentialsLoaded(true)
        })
        .catch(() => {
          // Silently fail - credentials are optional (user may not be admin)
          setCredentialsLoaded(true)
        })
    }
  }, [open, activeTab, credentialsLoaded])

  // Load sites when dialog opens
  useEffect(() => {
    if (open && !sitesLoaded) {
      api.getSites()
        .then((result) => {
          setSites(result.sites)
          setSitesLoaded(true)
        })
        .catch(() => {
          setSitesLoaded(true)
        })
    }
  }, [open, sitesLoaded])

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
    setLocation("")
    setSelectedSiteId(null)
    setSitesLoaded(false)
    setError(null)
    setTestResult(null)
    setCopied(false)
    setSettings(null)
    setEnrollmentKeys([])
    setSelectedKeyId(null)
    setMqttDataLoaded(false)
    setSelectedApiCredentialId(null)
    setSelectedSshCredentialId(null)
    setCredentialsLoaded(false)
    // Reset SNMP fields
    setEnableSnmp(false)
    setSnmpUseCustom(false)
    setSnmpVersion("v2c")
    setSnmpCommunity("")
    setSnmpPort("161")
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
      // Username is required only if not using a saved credential
      if (!selectedApiCredentialId && !apiUser.trim()) {
        throw new Error("Username is required")
      }
      // Password validation for SSH when not using saved SSH credential
      if (enableTerminal && !selectedSshCredentialId && !selectedApiCredentialId && !sshPassword && !apiPassword) {
        throw new Error("Password is required when SSH Terminal is enabled")
      }

      // If terminal is enabled and not using saved SSH creds, use SSH password if provided, otherwise fall back to API password
      const effectiveSshPassword = enableTerminal && !selectedSshCredentialId
        ? (sshPassword || apiPassword || undefined)
        : undefined

      const deviceData: DeviceCreate = {
        host: host.trim(),
        api_port: parseInt(apiPort) || 8728,
        api_ssl: apiSsl,
        // Use credential set ID or manual entry
        api_credential_id: selectedApiCredentialId || undefined,
        api_user: selectedApiCredentialId ? undefined : apiUser.trim(),
        api_password: selectedApiCredentialId ? undefined : (apiPassword || undefined),
        // SSH credentials
        ssh_credential_id: enableTerminal && selectedSshCredentialId ? selectedSshCredentialId : undefined,
        ssh_port: enableTerminal ? (parseInt(sshPort) || 22) : undefined,
        ssh_user: enableTerminal && !selectedSshCredentialId ? (sshUser.trim() || undefined) : undefined,
        ssh_password: effectiveSshPassword,
        name: name.trim() || undefined,
        location: location.trim() || undefined,
        site_id: selectedSiteId || undefined,
        role: selectedRole !== "auto" ? selectedRole : undefined,
        // SNMP monitoring
        snmp_enabled: enableSnmp,
        snmp_use_custom: enableSnmp && snmpUseCustom,
        snmp_version: enableSnmp && snmpUseCustom ? snmpVersion : undefined,
        snmp_port: enableSnmp && snmpUseCustom ? (parseInt(snmpPort) || 161) : undefined,
        snmp_community: enableSnmp && snmpUseCustom && snmpCommunity ? snmpCommunity : undefined,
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

  const generateContainerScript = () => {
    if (!selectedKey || !brokerHost) return ""

    // WebSocket URL for container agent
    const wsUrl = `ws://${brokerHost}:8000/api/v1/agent/ws`

    // Generate a random password for the API user
    const randomPass = Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 10)

    return `# rosctl Container Agent Setup Script
# Requires: RouterOS 7.4+ with container package enabled
# Run each section separately if you encounter issues

# === STEP 1: CLEANUP OLD INSTALLATION ===
/container/stop [find tag~"rosctl-agent"]
/container/remove [find tag~"rosctl-agent"]
/ip/address/remove [find comment="rosctl-agent"]
/interface/veth/remove [find name="veth-rosctl"]
/ip/firewall/nat/remove [find comment="rosctl-agent NAT"]
/user/remove [find name="rosctl-agent"]
/container/envs/remove [find list="rosctl-envs"]

# === STEP 2: SET REGISTRY (required for ghcr.io) ===
/container/config/set registry-url=https://ghcr.io tmpdir=disk1/tmp

# === STEP 3: CREATE VETH INTERFACE ===
/interface/veth/add name=veth-rosctl address=172.17.0.2/24 gateway=172.17.0.1

# === STEP 4: ADD IP ADDRESS TO VETH (RouterOS side) ===
/ip/address/add address=172.17.0.1/24 interface=veth-rosctl comment="rosctl-agent"

# === STEP 5: ADD NAT FOR CONTAINER ===
/ip/firewall/nat/add chain=srcnat src-address=172.17.0.0/24 action=masquerade comment="rosctl-agent NAT"

# === STEP 6: ENABLE API AND SSH SERVICES ===
/ip/service/enable api
/ip/service/enable ssh
# Add container network to SSH allowed addresses (for terminal proxy)
:do {
  :local currentAddr [/ip/service/get ssh address]
  :if ([:len \$currentAddr] = 0) do={
    /ip/service/set ssh address=172.17.0.0/24
  } else={
    :if ([:find \$currentAddr "172.17.0.0/24"] < 0) do={
      /ip/service/set ssh address=(\$currentAddr . ",172.17.0.0/24")
    }
  }
} on-error={ /ip/service/set ssh address=172.17.0.0/24 }

# === STEP 7: CREATE API USER ===
/user/add name=rosctl-agent password=${randomPass} group=full

# === STEP 8: CREATE CONTAINER ENVIRONMENT ===
/container/envs/add list=rosctl-envs key=ROSCTL_URL value="${wsUrl}"
/container/envs/add list=rosctl-envs key=ENROLLMENT_KEY value="${selectedKey.key}"
/container/envs/add list=rosctl-envs key=ROUTEROS_HOST value=172.17.0.1
/container/envs/add list=rosctl-envs key=ROUTEROS_PORT value=8728
/container/envs/add list=rosctl-envs key=ROUTEROS_USER value=rosctl-agent
/container/envs/add list=rosctl-envs key=ROUTEROS_PASS value=${randomPass}

# === STEP 9: CREATE CONTAINER ===
# Wait for this command to finish downloading the image (may take 30-60 seconds)
/container/add remote-image=ghcr.io/vivek-dodia/rosctl-agent:latest interface=veth-rosctl root-dir=rosctl-agent envlist=rosctl-envs logging=yes start-on-boot=yes

# === STEP 10: CHECK STATUS AND START ===
# Wait for download to complete, then:
/container/print
# When status shows "stopped", start it:
/container/start [find tag~"rosctl-agent"]

# === STEP 11: VERIFY ===
# Check logs for connection status:
/log/print where topics~"container"

# The agent will connect via WebSocket and appear on the Enrollment page.
# Adopt the device from there to complete setup.
`
  }

  const handleCopy = async () => {
    const script = activeTab === "container" ? generateContainerScript() : generateScript()
    if (script) {
      await navigator.clipboard.writeText(script)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const handleDownload = () => {
    const script = activeTab === "container" ? generateContainerScript() : generateScript()
    const filename = activeTab === "container" ? "rosctl-container-agent.rsc" : "rosctl-agent-setup.rsc"
    if (script) {
      const blob = new Blob([script], { type: "text/plain" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="bg-background border-border sm:max-w-[600px] max-h-[90vh] overflow-y-auto [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-muted-foreground/30">
        <DialogHeader>
          <DialogTitle>Add Device</DialogTitle>
          <DialogDescription>
            Add a new RouterOS device to manage.
          </DialogDescription>
        </DialogHeader>

        {/* Tabs */}
        <div className="flex gap-1 p-1 bg-secondary/50 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab("direct")}
            className={`flex-1 px-3 py-2.5 text-sm font-medium rounded-md transition-all ${
              activeTab === "direct"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
            }`}
          >
            Direct API
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("mqtt")}
            className={`flex-1 px-3 py-2.5 text-sm font-medium rounded-md transition-all ${
              activeTab === "mqtt"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
            }`}
          >
            via MQTT
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("container")}
            className={`flex-1 px-3 py-2.5 text-sm font-medium rounded-md transition-all ${
              activeTab === "container"
                ? "bg-foreground text-background shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-foreground/5"
            }`}
          >
            Container
          </button>
        </div>

        {activeTab === "direct" ? (
          <form onSubmit={handleSubmit}>
            <div className="grid gap-4 py-4 h-[680px] overflow-y-auto [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-border [&::-webkit-scrollbar-thumb]:rounded-full">
              {/* Host/IP */}
              <div className="grid gap-2">
                <Label htmlFor="host">
                  Host / IP Address <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="host"
                  placeholder="192.168.1.1 or router.example.com"
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  className="bg-background border-border"
                  disabled={loading}
                />
              </div>

              {/* API Port and SSL */}
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor="apiPort">
                    API Port
                  </Label>
                  <Input
                    id="apiPort"
                    type="number"
                    placeholder="8728"
                    value={apiPort}
                    onChange={(e) => setApiPort(e.target.value)}
                    className="bg-background border-border"
                    disabled={loading}
                  />
                </div>
                <div className="grid gap-2">
                  <Label>SSL</Label>
                  <button
                    type="button"
                    onClick={() => {
                      setApiSsl(!apiSsl)
                      setApiPort(apiSsl ? "8728" : "8729")
                    }}
                    className={`h-10 px-4 rounded-md border transition-colors ${
                      apiSsl
                        ? "bg-primary/10 border-primary text-primary"
                        : "bg-background border-border text-muted-foreground hover:bg-secondary/50"
                    }`}
                    disabled={loading}
                  >
                    {apiSsl ? "SSL Enabled" : "SSL Disabled"}
                  </button>
                </div>
              </div>
              <p className="text-xs text-muted-foreground -mt-2">Default: 8728 (non-SSL) or 8729 (SSL)</p>

              {/* API Credentials Section */}
              <div className="grid gap-3">
                {/* Saved Credentials Dropdown */}
                {apiCredentialSets.length > 0 && (
                  <div className="grid gap-2">
                    <Label>Use Saved Credentials</Label>
                    <Select
                      value={selectedApiCredentialId?.toString() || "manual"}
                      onValueChange={(v) => {
                        if (v === "manual") {
                          setSelectedApiCredentialId(null)
                          setApiUser("")
                        } else {
                          setSelectedApiCredentialId(parseInt(v))
                          const cred = apiCredentialSets.find(c => c.id === parseInt(v))
                          if (cred) setApiUser(cred.username)
                        }
                      }}
                    >
                      <SelectTrigger className="bg-background border-border">
                        <SelectValue placeholder="Select saved credentials or enter manually" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="manual">Enter credentials manually</SelectItem>
                        {apiCredentialSets.map((cred) => (
                          <SelectItem key={cred.id} value={cred.id.toString()}>
                            {cred.name} ({cred.username})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {/* Show selected credential info */}
                {selectedApiCredentialId && (
                  <div className="p-3 bg-secondary/30 rounded-lg border border-border">
                    <p className="text-sm text-muted-foreground">
                      Using saved credentials: <span className="font-medium text-foreground">
                        {apiCredentialSets.find(c => c.id === selectedApiCredentialId)?.name}
                      </span>
                    </p>
                  </div>
                )}

                {/* Manual Entry - shown when no credential set selected */}
                {!selectedApiCredentialId && (
                  <>
                    {/* Username */}
                    <div className="grid gap-2">
                      <Label htmlFor="apiUser">
                        API Username <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="apiUser"
                        placeholder="admin"
                        value={apiUser}
                        onChange={(e) => setApiUser(e.target.value)}
                        className="bg-background border-border"
                        disabled={loading}
                      />
                    </div>

                    {/* Password */}
                    <div className="grid gap-2">
                      <Label htmlFor="apiPassword">
                        API Password
                      </Label>
                      <Input
                        id="apiPassword"
                        type="password"
                        placeholder="Enter password"
                        value={apiPassword}
                        onChange={(e) => setApiPassword(e.target.value)}
                        className="bg-background border-border"
                        disabled={loading}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Enable Terminal Toggle */}
              <div className="grid gap-2 pt-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEnableTerminal(!enableTerminal)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                    enableTerminal
                      ? "bg-primary/10 border-primary text-foreground"
                      : "bg-background border-border text-muted-foreground hover:border-muted-foreground/30"
                  }`}
                  disabled={loading}
                >
                  <Terminal className="h-5 w-5" />
                  <div className="flex-1 text-left">
                    <div className="font-medium">Enable SSH Terminal</div>
                    <div className="text-xs opacity-70">Allow full terminal access via SSH</div>
                  </div>
                  <div className={`w-10 h-6 rounded-full transition-colors ${enableTerminal ? "bg-primary" : "bg-border"}`}>
                    <div className={`w-5 h-5 rounded-full bg-background mt-0.5 transition-transform ${enableTerminal ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                  </div>
                </button>
              </div>

              {/* SSH Settings (shown when terminal enabled) */}
              {enableTerminal && (
                <div className="grid gap-4 p-4 bg-secondary/30 rounded-lg border border-border">
                  {/* Saved SSH Credentials Dropdown */}
                  {sshCredentialSets.length > 0 && (
                    <div className="grid gap-2">
                      <Label>Use Saved SSH Credentials</Label>
                      <Select
                        value={selectedSshCredentialId?.toString() || "manual"}
                        onValueChange={(v) => {
                          if (v === "manual") {
                            setSelectedSshCredentialId(null)
                            setSshUser("")
                          } else {
                            setSelectedSshCredentialId(parseInt(v))
                            const cred = sshCredentialSets.find(c => c.id === parseInt(v))
                            if (cred) setSshUser(cred.username)
                          }
                        }}
                      >
                        <SelectTrigger className="bg-background border-border">
                          <SelectValue placeholder="Select saved credentials or enter manually" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="manual">Enter credentials manually</SelectItem>
                          {sshCredentialSets.map((cred) => (
                            <SelectItem key={cred.id} value={cred.id.toString()}>
                              {cred.name} ({cred.username})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  {/* Show selected SSH credential info */}
                  {selectedSshCredentialId && (
                    <div className="p-3 bg-background/50 rounded-lg border border-border">
                      <p className="text-sm text-muted-foreground">
                        Using saved SSH credentials: <span className="font-medium text-foreground">
                          {sshCredentialSets.find(c => c.id === selectedSshCredentialId)?.name}
                        </span>
                      </p>
                    </div>
                  )}

                  {/* Manual SSH Entry - shown when no credential set selected */}
                  {!selectedSshCredentialId && (
                    <>
                      <div className="grid gap-2">
                        <Label htmlFor="sshUser">
                          SSH Username
                        </Label>
                        <Input
                          id="sshUser"
                          placeholder="Leave empty to use API username"
                          value={sshUser}
                          onChange={(e) => setSshUser(e.target.value)}
                          className="bg-background border-border"
                          disabled={loading}
                        />
                      </div>

                      <div className="grid gap-2">
                        <Label htmlFor="sshPassword">
                          SSH Password
                        </Label>
                        <Input
                          id="sshPassword"
                          type="password"
                          placeholder="Leave empty to use API password"
                          value={sshPassword}
                          onChange={(e) => setSshPassword(e.target.value)}
                          className="bg-background border-border"
                          disabled={loading}
                        />
                      </div>
                    </>
                  )}

                  <div className="grid gap-2">
                    <Label htmlFor="sshPort">
                      SSH Port
                    </Label>
                    <Input
                      id="sshPort"
                      type="number"
                      placeholder="22"
                      value={sshPort}
                      onChange={(e) => setSshPort(e.target.value)}
                      className="bg-background border-border"
                      disabled={loading}
                    />
                  </div>
                </div>
              )}

              {/* Enable SNMP Monitoring Toggle */}
              <div className="grid gap-2">
                <button
                  type="button"
                  onClick={() => setEnableSnmp(!enableSnmp)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border transition-colors ${
                    enableSnmp
                      ? "bg-primary/10 border-primary text-foreground"
                      : "bg-background border-border text-muted-foreground hover:border-muted-foreground/30"
                  }`}
                  disabled={loading}
                >
                  <Activity className="h-5 w-5" />
                  <div className="flex-1 text-left">
                    <div className="font-medium">Enable SNMP Monitoring</div>
                    <div className="text-xs opacity-70">Background health checks via SNMP</div>
                  </div>
                  <div className={`w-10 h-6 rounded-full transition-colors ${enableSnmp ? "bg-primary" : "bg-border"}`}>
                    <div className={`w-5 h-5 rounded-full bg-background mt-0.5 transition-transform ${enableSnmp ? "translate-x-[18px]" : "translate-x-0.5"}`} />
                  </div>
                </button>
              </div>

              {/* SNMP Settings (shown when SNMP enabled) */}
              {enableSnmp && (
                <div className="grid gap-4 p-4 bg-secondary/30 rounded-lg border border-border">
                  {/* Use Custom Settings Checkbox */}
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="snmpUseCustom"
                      checked={snmpUseCustom}
                      onChange={(e) => setSnmpUseCustom(e.target.checked)}
                      className="h-4 w-4"
                      disabled={loading}
                    />
                    <Label htmlFor="snmpUseCustom" className="text-sm font-normal cursor-pointer">
                      Use custom SNMP settings
                    </Label>
                  </div>

                  {snmpUseCustom ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-2">
                          <Label htmlFor="snmpVersion">SNMP Version</Label>
                          <Select value={snmpVersion} onValueChange={setSnmpVersion} disabled={loading}>
                            <SelectTrigger className="bg-background border-border">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="v1">SNMPv1</SelectItem>
                              <SelectItem value="v2c">SNMPv2c</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="snmpPort">SNMP Port</Label>
                          <Input
                            id="snmpPort"
                            type="number"
                            placeholder="161"
                            value={snmpPort}
                            onChange={(e) => setSnmpPort(e.target.value)}
                            className="bg-background border-border"
                            disabled={loading}
                          />
                        </div>
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor="snmpCommunity">Community String</Label>
                        <Input
                          id="snmpCommunity"
                          type="password"
                          placeholder="e.g., public"
                          value={snmpCommunity}
                          onChange={(e) => setSnmpCommunity(e.target.value)}
                          className="bg-background border-border"
                          disabled={loading}
                        />
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      Using global SNMP defaults from Settings
                    </p>
                  )}
                </div>
              )}

              {/* Device Name (optional) */}
              <div className="grid gap-2">
                <Label htmlFor="name">
                  Device Name
                </Label>
                <Input
                  id="name"
                  placeholder="e.g., Core Router 1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="bg-background border-border"
                  disabled={loading}
                />
                <p className="text-xs text-muted-foreground">Optional display name</p>
              </div>

              {/* Location (optional) */}
              <div className="grid gap-2">
                <Label htmlFor="location">
                  Location
                </Label>
                <Input
                  id="location"
                  placeholder="e.g., Server Room A, Rack 12"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="bg-background border-border"
                  disabled={loading}
                />
                <p className="text-xs text-muted-foreground">Physical location of the device</p>
              </div>

              {/* Site (optional) */}
              <div className="grid gap-2">
                <Label htmlFor="site">
                  Site
                </Label>
                <Select
                  value={selectedSiteId?.toString() || "none"}
                  onValueChange={(v) => setSelectedSiteId(v === "none" ? null : parseInt(v))}
                  disabled={loading}
                >
                  <SelectTrigger className="bg-background border-border">
                    <SelectValue placeholder="Select a site" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No site</SelectItem>
                    {sites.map((site) => (
                      <SelectItem key={site.id} value={site.id.toString()}>
                        {site.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Optional site for organization</p>
              </div>

              {/* Role (optional, inferred from board when left on Auto) */}
              <div className="grid gap-2">
                <Label htmlFor="role">Role</Label>
                <Select value={selectedRole} onValueChange={setSelectedRole} disabled={loading}>
                  <SelectTrigger id="role" className="bg-background border-border">
                    <SelectValue placeholder="Auto-detect from model" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">Auto-detect from model</SelectItem>
                    {DEVICE_ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Access points and CPEs open in the simplified view by default
                </p>
              </div>

              {/* Error message */}
              {error && (
                <div className="text-destructive text-sm bg-destructive/10 p-3 rounded-lg">
                  {error}
                </div>
              )}

              {/* Test result */}
              {testResult && (
                <div
                  className={`text-sm p-3 rounded-lg ${
                    testResult.success
                      ? "text-foreground bg-secondary"
                      : "text-muted-foreground bg-secondary"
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

            <DialogFooter className="mt-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={loading || testing}
              >
                {testResult?.success ? "Close" : "Cancel"}
              </Button>
              <Button
                type="submit"
                disabled={loading || testing || testResult?.success}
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
        ) : activeTab === "mqtt" ? (
          /* MQTT Tab */
          <div>
            <div className="grid gap-4 py-4">
              {!mqttDataLoaded ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-6 w-6 animate-spin text-foreground" />
                </div>
              ) : settings && !settings.mqtt_agent_enabled ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">MQTT Agent Connections Disabled</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    This connection method is switched off. Enable it under Settings, Agent Settings.
                  </p>
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-2 text-sm font-medium text-foreground hover:underline"
                    onClick={() => onOpenChange(false)}
                  >
                    Open Settings
                  </Link>
                </div>
              ) : !brokerHost ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">MQTT Broker Not Configured</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    Configure the MQTT broker address in Settings first.
                  </p>
                  <Link
                    href="/settings"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-primary hover:underline text-sm"
                  >
                    Go to Settings
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : enrollmentKeys.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">No Enrollment Keys</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    Create an enrollment key to register devices.
                  </p>
                  <Link
                    href="/enrollment"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-primary hover:underline text-sm"
                  >
                    Go to Enrollment
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <div className="grid gap-4">
                  {/* Enrollment Key Selection */}
                  <div className="grid gap-2">
                    <Label>Enrollment Key</Label>
                    <Select
                      value={selectedKeyId?.toString() || ""}
                      onValueChange={(value) => setSelectedKeyId(parseInt(value))}
                    >
                      <SelectTrigger className="w-full bg-background border-border focus:ring-ring focus:ring-offset-0">
                        <SelectValue placeholder="Select an enrollment key" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {enrollmentKeys.map((key) => (
                          <SelectItem
                            key={key.id}
                            value={key.id.toString()}
                            className="focus:bg-accent focus:text-accent-foreground"
                          >
                            {key.description || key.key.substring(0, 20) + "..."}
                            {key.max_uses ? ` (${key.uses}/${key.max_uses} uses)` : ` (${key.uses} uses)`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Instructions */}
                  <div className="bg-secondary/30 rounded-lg border border-border p-3">
                    <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside">
                      <li>Ensure <code className="text-primary bg-primary/10 px-1 py-0.5 rounded">iot</code> package is installed (RouterOS 7.x)</li>
                      <li>Run the script below in RouterOS terminal</li>
                      <li>Adopt the device from the <Link href="/enrollment" className="text-primary hover:underline">Enrollment</Link> page</li>
                    </ol>
                  </div>

                  {/* Script Actions */}
                  <div className="grid gap-2">
                    <Label>RouterOS Script</Label>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-background hover:bg-secondary/50 border border-border text-foreground rounded-lg transition-colors"
                      >
                        {copied ? (
                          <>
                            <Check className="h-4 w-4 text-foreground" />
                            Copied to Clipboard
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            Copy Script
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownload}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-background hover:bg-secondary/50 border border-border text-foreground rounded-lg transition-colors"
                      >
                        <Download className="h-4 w-4" />
                        Download .rsc
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
              >
                Close
              </Button>
            </DialogFooter>
          </div>
        ) : (
          /* Container Agent Tab */
          <div>
            <div className="grid gap-4 py-4">
              {!mqttDataLoaded ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="h-6 w-6 animate-spin text-foreground" />
                </div>
              ) : settings && !settings.container_agent_enabled ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">Container Agent Connections Disabled</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    This connection method is switched off. Enable it under Settings, Agent Settings.
                  </p>
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-2 text-sm font-medium text-foreground hover:underline"
                    onClick={() => onOpenChange(false)}
                  >
                    Open Settings
                  </Link>
                </div>
              ) : !brokerHost ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">Server Address Not Configured</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    Configure the public server address in Settings first.
                  </p>
                  <Link
                    href="/settings"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-primary hover:underline text-sm"
                  >
                    Go to Settings
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : enrollmentKeys.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mb-3" />
                  <p className="text-foreground font-medium mb-2">No Enrollment Keys</p>
                  <p className="text-muted-foreground text-sm mb-4">
                    Create an enrollment key to register devices.
                  </p>
                  <Link
                    href="/enrollment"
                    onClick={handleClose}
                    className="inline-flex items-center gap-2 text-primary hover:underline text-sm"
                  >
                    Go to Enrollment
                    <ExternalLink className="h-4 w-4" />
                  </Link>
                </div>
              ) : (
                <div className="grid gap-4">
                  {/* Enrollment Key Selection */}
                  <div className="grid gap-2">
                    <Label>Enrollment Key</Label>
                    <Select
                      value={selectedKeyId?.toString() || ""}
                      onValueChange={(value) => setSelectedKeyId(parseInt(value))}
                    >
                      <SelectTrigger className="w-full bg-background border-border focus:ring-ring focus:ring-offset-0">
                        <SelectValue placeholder="Select an enrollment key" />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border">
                        {enrollmentKeys.map((key) => (
                          <SelectItem
                            key={key.id}
                            value={key.id.toString()}
                            className="focus:bg-accent focus:text-accent-foreground"
                          >
                            {key.description || key.key.substring(0, 20) + "..."}
                            {key.max_uses ? ` (${key.uses}/${key.max_uses} uses)` : ` (${key.uses} uses)`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Requirements */}
                  <div className="bg-secondary/30 rounded-lg border border-border p-3">
                    <p className="text-xs text-muted-foreground font-medium mb-2">Requirements:</p>
                    <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                      <li>RouterOS 7.4+ with <code className="text-primary bg-primary/10 px-1 py-0.5 rounded">container</code> package</li>
                      <li>ARM64 or x86_64 device (CCR2xxx, RB5009, CHR)</li>
                      <li>USB storage or disk for container rootfs</li>
                    </ul>
                  </div>

                  {/* Instructions */}
                  <div className="bg-secondary/30 rounded-lg border border-border p-3">
                    <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside">
                      <li>Run the script below in RouterOS terminal</li>
                      <li>Wait for the container image to download</li>
                      <li>Adopt the device from the <Link href="/enrollment" className="text-primary hover:underline">Enrollment</Link> page</li>
                    </ol>
                  </div>

                  {/* Script Actions */}
                  <div className="grid gap-2">
                    <Label>RouterOS Script</Label>
                    <div className="flex gap-3">
                      <button
                        type="button"
                        onClick={handleCopy}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-background hover:bg-secondary/50 border border-border text-foreground rounded-lg transition-colors"
                      >
                        {copied ? (
                          <>
                            <Check className="h-4 w-4 text-foreground" />
                            Copied to Clipboard
                          </>
                        ) : (
                          <>
                            <Copy className="h-4 w-4" />
                            Copy Script
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownload}
                        className="flex-1 flex items-center justify-center gap-2 px-4 py-3 bg-background hover:bg-secondary/50 border border-border text-foreground rounded-lg transition-colors"
                      >
                        <Download className="h-4 w-4" />
                        Download .rsc
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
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
