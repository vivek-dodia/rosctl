"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { BridgeForm } from "@/components/forms/bridge-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

export default function NewBridgePage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const deviceData = await api.getDevice(deviceId)
      setDevice(deviceData)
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
          <div className="max-w-4xl mx-auto px-4 py-6">
            <ResourcePageHeader
              breadcrumbs={[
                { label: "Devices", href: "/devices" },
                { label: deviceName, href: `/devices/${deviceId}` },
                { label: "Bridge", href: `/devices/${deviceId}?section=bridge` },
                { label: "Create Bridge" },
              ]}
              title="Create Bridge"
              description="Create a new bridge interface for Layer 2 switching."
            />

            <div className="mt-8">
              <BridgeForm
                deviceId={deviceId}
                bridge={null}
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
