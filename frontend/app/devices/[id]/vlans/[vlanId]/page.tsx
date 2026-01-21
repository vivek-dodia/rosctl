"use client"

import { useState, useEffect, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Header } from "@/components/header"
import { ResourcePageHeader } from "@/components/resource-page-header"
import { VlanForm } from "@/components/forms/vlan-form"
import { StagingProvider } from "@/contexts/staging-context"
import { api, Device } from "@/lib/api"

interface VlanData {
  id?: string
  ".id"?: string
  name?: string
  vlan_id?: string
  interface?: string
  mtu?: string
  use_service_tag?: string
  arp?: string
  disabled?: string
  comment?: string
}

export default function EditVlanPage() {
  const params = useParams()
  const router = useRouter()
  const deviceId = parseInt(params.id as string)
  // Decode the vlanId from URL (RouterOS IDs like *1 are encoded as %2A1)
  const vlanId = decodeURIComponent(params.vlanId as string)

  const [device, setDevice] = useState<Device | null>(null)
  const [vlan, setVlan] = useState<VlanData | null>(null)
  const [interfaces, setInterfaces] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)

      const [deviceData, vlansResult, interfacesResult] = await Promise.all([
        api.getDevice(deviceId),
        api.executeCommand(deviceId, "/interface/vlan/print"),
        api.executeCommand(deviceId, "/interface/print"),
      ])

      setDevice(deviceData)

      if (vlansResult.success && vlansResult.data) {
        // Find the VLAN by ID
        const foundVlan = vlansResult.data.find(
          (v: VlanData) => (v.id || v[".id"]) === vlanId
        )
        if (foundVlan) {
          setVlan(foundVlan)
        } else {
          setError("VLAN not found")
        }
      } else {
        setError(vlansResult.error || "Failed to fetch VLAN data")
      }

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
  }, [deviceId, vlanId])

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
  const vlanName = vlan?.name || "VLAN"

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
                { label: vlanName },
              ]}
              title={`Edit ${vlanName}`}
              description="Modify the VLAN interface settings."
            />

            <div className="mt-8">
              <VlanForm
                deviceId={deviceId}
                vlan={vlan}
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
