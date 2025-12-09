"use client"

import { Sidebar } from "@/components/sidebar"
import { Header } from "@/components/header"
import { ConfigTemplates } from "@/components/config-templates"
import { ConfigEditor } from "@/components/config-editor"
import { ConfigDiff } from "@/components/config-diff"
import { useState } from "react"

export default function BulkConfigPage() {
  const [selectedTemplate, setSelectedTemplate] = useState<string | null>(null)
  const [showDiff, setShowDiff] = useState(false)

  return (
    <div className="relative h-screen w-full bg-background text-foreground overflow-hidden">
      <Header />

      <div className="h-full overflow-y-auto no-scrollbar">
        <main className="flex gap-6 p-6 pt-20 min-h-full">
          <Sidebar />

          <div className="flex-1 flex flex-col gap-6 min-w-0">
            <div>
              <h1 className="text-2xl font-bold text-foreground">Bulk Configuration</h1>
              <p className="text-sm text-muted-foreground">Push configuration templates to multiple devices</p>
            </div>

            {!showDiff ? (
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <ConfigTemplates selectedTemplate={selectedTemplate} onSelectTemplate={setSelectedTemplate} />
                <div className="xl:col-span-2">
                  <ConfigEditor templateId={selectedTemplate} onApply={() => setShowDiff(true)} />
                </div>
              </div>
            ) : (
              <ConfigDiff onBack={() => setShowDiff(false)} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
