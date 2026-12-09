import * as React from 'react'

import { AppSidebar } from '@/components/shell/app-sidebar'
import { Topbar } from '@/components/shell/topbar'
import { CompanionProvider } from '@/components/shell/companion-provider'

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <CompanionProvider>
      <div className="relative flex min-h-screen w-full">
        {/* Ambient backdrop tint */}
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute -top-40 -left-40 h-[420px] w-[420px] rounded-full bg-blue-500/10 blur-3xl" />
          <div className="absolute -right-40 -bottom-40 h-[480px] w-[480px] rounded-full bg-cyan-500/10 blur-3xl" />
        </div>

        <AppSidebar className="sticky top-0 hidden h-screen lg:flex" />

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar />
          <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
            <div className="mx-auto w-full max-w-7xl">{children}</div>
          </main>
        </div>
      </div>
    </CompanionProvider>
  )
}
