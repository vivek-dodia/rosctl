"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { VlanForm } from "@/components/forms/vlan-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

export default function NewVlanPage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [interfaces, setInterfaces] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const [deviceData, interfacesResult] = await Promise.all([
        api.getDevice(deviceId),
        api.executeCommand(deviceId, "/interface/print"),
      ])

      setDevice(deviceData)

      if (interfacesResult.success && interfacesResult.data) {
        const ifaceNames = interfacesResult.data
          .map((iface: any) => iface.name)
          .filter((name: string) => name && !name.startsWith("vlan"))
          .sort()
        setInterfaces(ifaceNames)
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
    router.push(`/devices/${deviceId}?section=vlans`)
  }

  const handleCancel = () => {
    router.push(`/devices/${deviceId}?section=vlans`)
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
          <div className="max-w-4xl mx-auto px-4 py-6">
            <ResourcePageHeader
              breadcrumbs={[
                { label: "Devices", href: "/devices" },
                { label: deviceName, href: `/devices/${deviceId}` },
                { label: "VLANs", href: `/devices/${deviceId}?section=vlans` },
                { label: "Create VLAN" },
              ]}
              title="Create VLAN"
              description="Create a new VLAN interface for network segmentation."
            />

            <div className="mt-8">
              <VlanForm
                deviceId={deviceId}
                vlan={null}
                interfaces={interfaces}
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
