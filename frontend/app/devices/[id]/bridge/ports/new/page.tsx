"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { BridgePortForm } from "@/components/forms/bridge-port-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

export default function NewBridgePortPage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [interfaces, setInterfaces] = useState<string[]>([])
  const [bridges, setBridges] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const [deviceData, interfacesResult, bridgesResult] = await Promise.all([
        api.getDevice(deviceId),
        api.executeCommand(deviceId, "/interface/print"),
        api.executeCommand(deviceId, "/interface/bridge/print"),
      ])

      setDevice(deviceData)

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
  }, [deviceId])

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
                { label: "Add Port" },
              ]}
              title="Add Bridge Port"
              description="Add an interface to a bridge with specified settings."
            />

            <div className="mt-8">
              <BridgePortForm
                deviceId={deviceId}
                port={null}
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
