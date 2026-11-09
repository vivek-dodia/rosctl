"use client"

import { Play, Save, Server, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useState, useEffect } from "react"
import { api, Device } from "@/lib/api"

const templateCode: Record<string, string> = {
  "firewall-basic": `/ip firewall filter
add chain=input action=accept connection-state=established,related comment="Accept established"
add chain=input action=accept protocol=icmp comment="Accept ICMP"
add chain=input action=accept src-address=192.168.88.0/24 comment="Accept from LAN"
add chain=input action=drop in-interface-list=WAN comment="Drop from WAN"

add chain=forward action=accept connection-state=established,related comment="Accept established"
add chain=forward action=accept src-address=192.168.88.0/24 comment="Accept from LAN"
add chain=forward action=drop comment="Drop all other forward"`,
  "wifi-guest": `/interface bridge add name=bridge-guest
/interface wireless set wlan1 mode=ap-bridge ssid=Guest-WiFi security-profile=guest
/ip address add address=10.10.10.1/24 interface=bridge-guest
/ip pool add name=guest-pool ranges=10.10.10.10-10.10.10.254
/ip dhcp-server add name=guest-dhcp interface=bridge-guest address-pool=guest-pool`,
  "vlan-setup": `/interface vlan add interface=ether1 vlan-id=100 name=vlan100
/interface vlan add interface=ether1 vlan-id=200 name=vlan200
/interface bridge add name=bridge-vlan100
/interface bridge add name=bridge-vlan200
/interface bridge port add bridge=bridge-vlan100 interface=vlan100
/interface bridge port add bridge=bridge-vlan200 interface=vlan200`,
  "ntp-sync": `/system ntp client set enabled=yes
/system ntp client servers add address=time.google.com
/system ntp client servers add address=pool.ntp.org
/system clock set time-zone-name=UTC`,
}

interface ConfigEditorProps {
  templateId: string | null
  onApply: () => void
}

export function ConfigEditor({ templateId, onApply }: ConfigEditorProps) {
  const [code, setCode] = useState("")
  const [selectedDevices, setSelectedDevices] = useState<number[]>([])
  const [devices, setDevices] = useState<Device[]>([])

  useEffect(() => {
    // Device picker: the list endpoint pages at 50 by default, so ask for the maximum page sorted by name
    api.getDevices({ limit: 200, sort: "name", order: "asc" }).then((result) => {
      setDevices(result.devices)
    }).catch(console.error)
  }, [])

  const currentCode = templateId ? templateCode[templateId] || "" : code

  const onlineDevices = devices.filter((d) => d.status === "online")

  const toggleDevice = (id: number) => {
    if (selectedDevices.includes(id)) {
      setSelectedDevices(selectedDevices.filter((i) => i !== id))
    } else {
      setSelectedDevices([...selectedDevices, id])
    }
  }

  const selectAll = () => {
    if (selectedDevices.length === onlineDevices.length) {
      setSelectedDevices([])
    } else {
      setSelectedDevices(onlineDevices.map((d) => d.id))
    }
  }

  // Display name helper
  const getDisplayName = (device: Device) => {
    return device.identity || device.name || device.host
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-foreground">
          {templateId ? "Edit Template" : "Custom Configuration"}
        </h2>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline">
            <Save className="h-4 w-4 mr-1" />
            Save
          </Button>
          <Button
            size="sm"
            className="bg-foreground text-white hover:bg-[#00A0CC]"
            disabled={selectedDevices.length === 0}
            onClick={onApply}
          >
            <Play className="h-4 w-4 mr-1" />
            Apply to {selectedDevices.length} Device{selectedDevices.length !== 1 ? "s" : ""}
          </Button>
        </div>
      </div>

      {/* Code Editor - stays dark for code readability */}
      <div className="bg-[#0a0a0a] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 border-b border-[#1F1F1F]">
          <span className="text-xs text-[#666]">RouterOS Script</span>
          <span className="text-xs text-[#666]">{currentCode.split("\n").length} lines</span>
        </div>
        <textarea
          value={currentCode}
          onChange={(e) => setCode(e.target.value)}
          className="w-full h-64 p-4 bg-transparent text-[#4ADE80] font-mono text-sm resize-none focus:outline-none"
          placeholder="# Enter RouterOS commands here..."
          spellCheck={false}
        />
      </div>

      {/* Target Devices */}
      <div className="bg-card rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-medium text-foreground">Target Devices</h3>
          <button onClick={selectAll} className="text-xs text-foreground hover:underline">
            {selectedDevices.length === onlineDevices.length ? "Deselect All" : "Select All"}
          </button>
        </div>

        {onlineDevices.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No online devices available</p>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-2">
            {onlineDevices.map((device) => {
              const isSelected = selectedDevices.includes(device.id)
              return (
                <button
                  key={device.id}
                  onClick={() => toggleDevice(device.id)}
                  className={`flex items-center gap-2 p-3 rounded-xl transition-colors text-left ${
                    isSelected
                      ? "bg-foreground/10 border border-foreground/30"
                      : "bg-secondary border border-transparent hover:bg-accent"
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded flex items-center justify-center ${
                      isSelected ? "bg-foreground" : "bg-muted"
                    }`}
                  >
                    {isSelected && <Check className="h-3 w-3 text-white" />}
                  </div>
                  <Server className={`h-4 w-4 ${isSelected ? "text-foreground" : "text-muted-foreground"}`} />
                  <div className="flex-1 min-w-0">
                    <span
                      className={`text-sm font-medium block truncate ${isSelected ? "text-foreground" : "text-muted-foreground"}`}
                    >
                      {getDisplayName(device)}
                    </span>
                    <span className="text-xs text-muted-foreground">{device.host}</span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
