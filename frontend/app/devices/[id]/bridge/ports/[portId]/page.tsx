"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { BridgePortForm } from "@/components/forms/bridge-port-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

interface BridgePortData {
  id?: string
  ".id"?: string
  interface?: string
  bridge?: string
  priority?: string
  path_cost?: string
  internal_path_cost?: string
  edge?: string
  point_to_point?: string
  pvid?: string
  frame_types?: string
  ingress_filtering?: string
  tag_stacking?: string
  bpdu_guard?: string
  restricted_role?: string
  restricted_tcn?: string
  trusted?: string
  learn?: string
  unknown_unicast_flood?: string
  unknown_multicast_flood?: string
  broadcast_flood?: string
  multicast_router?: string
  fast_leave?: string
  hw?: string
  auto_isolate?: string
  horizon?: string
  disabled?: string
  comment?: string
}

export default function EditBridgePortPage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)
  // Decode the portId from URL (RouterOS IDs like *1 are encoded as %2A1)
  const portId = decodeURIComponent(params.portId as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [port, setPort] = useState<BridgePortData | null>(null)
  const [interfaces, setInterfaces] = useState<string[]>([])
  const [bridges, setBridges] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const [deviceData, portsResult, interfacesResult, bridgesResult] = await Promise.all([
        api.getDevice(deviceId),
        api.executeCommand(deviceId, "/interface/bridge/port/print detail"),
        api.executeCommand(deviceId, "/interface/print"),
        api.executeCommand(deviceId, "/interface/bridge/print"),
      ])

      setDevice(deviceData)

      if (portsResult.success && portsResult.data) {
        // Find the port by ID
        const foundPort = portsResult.data.find(
          (p: BridgePortData) => (p.id || p[".id"]) === portId
        )
        if (foundPort) {
          setPort(foundPort)
        } else {
          setError("Bridge port not found")
        }
      } else {
        setError(portsResult.error || "Failed to fetch bridge port data")
      }

      if (interfacesResult.success && interfacesResult.data) {
        const ifaceNames = interfacesResult.data
          .map((iface: any) => iface.name)
          .filter((name: string) => name)
          .sort()
        setInterfaces(ifaceNames)
      }

      if (bridgesResult.success && bridgesResult.data) {
        const bridgeNames = bridgesResult.data
          .map((bridge: any) => bridge.name)
          .filter((name: string) => name)
        setBridges(bridgeNames)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data")
    } finally {
      setLoading(false)
    }
  }, [deviceId, portId])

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
  const portName = port?.interface || "Bridge Port"

  return (
    <StagingProvider deviceId={deviceId}>
      <div className="relative min-h-screen w-full bg-background text-foreground">
        <Header />

        <main className="pt-14 pb-8">
          <div className="max-w-5xl mx-auto px-4 py-6">
            <ResourcePageHeader
              breadcrumbs={[
                { label: "Devices", href: "/devices" },
                { label: deviceName, href: `/devices/${deviceId}` },
                { label: "Bridge", href: `/devices/${deviceId}?section=bridge` },
                { label: portName },
              ]}
              title={`Edit ${portName}`}
              description="Modify bridge port settings. Changes will be applied to the device."
            />

            <div className="mt-8">
              <BridgePortForm
                deviceId={deviceId}
                port={port}
                interfaces={interfaces}
                bridges={bridges}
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
