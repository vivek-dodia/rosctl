"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { BridgeForm } from "@/components/forms/bridge-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

interface BridgeData {
  id?: string
  ".id"?: string
  name?: string
  mtu?: string
  arp?: string
  admin_mac?: string
  auto_mac?: string
  protocol_mode?: string
  priority?: string
  max_message_age?: string
  forward_delay?: string
  transmit_hold_count?: string
  ageing_time?: string
  vlan_filtering?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  ether_type?: string
  fast_forward?: string
  igmp_snooping?: string
  dhcp_snooping?: string
  disabled?: string
  comment?: string
}

export default function EditBridgePage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)
  // Decode the bridgeId from URL (RouterOS IDs like *1 are encoded as %2A1)
  const bridgeId = decodeURIComponent(params.bridgeId as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [bridge, setBridge] = useState<BridgeData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const [deviceData, bridgesResult] = await Promise.all([
        api.getDevice(deviceId),
        api.executeCommand(deviceId, "/interface/bridge/print detail"),
      ])

      setDevice(deviceData)

      if (bridgesResult.success && bridgesResult.data) {
        // Find the bridge by ID
        const foundBridge = bridgesResult.data.find(
          (b: BridgeData) => (b.id || b[".id"]) === bridgeId
        )
        if (foundBridge) {
          setBridge(foundBridge)
        } else {
          setError("Bridge not found")
        }
      } else {
        setError(bridgesResult.error || "Failed to fetch bridge data")
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, bridgeId])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  const handleSuccess = () => {
    router.push(`/devices/${deviceId}?section=bridge`)
  }

  const handleCancel = () => {
    router.push(`/devices/${deviceId}?section=bridge`)
  }

  if (loading) {
    return (
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />
        <div className="flex items-center justify-center h-screen">
          <Loader2 className="h-8 w-8 animate-spin text-foreground" />
        </div>
      </div>
    )
  }

  if (error || !device) {
    return (
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />
        <div className="flex items-center justify-center h-screen">
          <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-6 text-center">
            <p className="text-destructive">{error || "Device not found"}</p>
          </div>
        </div>
      </div>
    )
  }

  const deviceName = device.identity || device.name || device.host || `Device ${deviceId}`
  const bridgeName = bridge?.name || "Bridge"

  return (
    <StagingProvider deviceId={deviceId}>
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />

        <main className="pt-14 pb-8">
          <div className="max-w-4xl mx-auto px-4 py-6">
            <ResourcePageHeader
              breadcrumbs={[
                { label: "Devices", href: "/devices" },
                { label: deviceName, href: `/devices/${deviceId}` },
                { label: "Bridge", href: `/devices/${deviceId}?section=bridge` },
                { label: bridgeName },
              ]}
              title={`Edit ${bridgeName}`}
              description="Modify bridge interface settings."
            />

            <div className="mt-8">
              <BridgeForm
                deviceId={deviceId}
                bridge={bridge}
                onSuccess={handleSuccess}
                onCancel={handleCancel}
              />
            </div>
          </div>
        </main>
      </div>
    </StagingProvider>
  )
}
