import * as React from 'react'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { ModeToggle } from '@/components/mode-toggle'
import { accentCssVars } from '@/lib/branding'
import { getTenantBrandingFromHost } from '@/lib/tenant-branding'
import { FluidBlob } from '@/components/shared/motion'

// Pre-login tenant branding (E3): on a college subdomain
// (slug.<TENANT_ROOT_DOMAIN>) the login chrome carries the
// college's name, product name and accent colour. With no root
// domain configured this resolves to null and the page is exactly
// the platform-branded one. The logo stays session-only (private
// store), so the cap icon remains until sign-in.
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const tenant = await getTenantBrandingFromHost()
  return (
    <div
      className="relative flex min-h-screen flex-col overflow-hidden"
      style={accentCssVars(tenant?.primaryColor) as React.CSSProperties | undefined}
    >
      <FluidBlob />
      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="bg-primary text-primary-foreground flex h-9 w-9 items-center justify-center rounded-[10px]">
            <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <span className="text-base font-semibold tracking-[-0.02em]">
            {tenant ? tenant.collegeName : 'College Companion'}
          </span>
          {tenant && tenant.productName !== tenant.collegeName ? (
            <span className="text-muted-foreground text-xs">{tenant.productName}</span>
          ) : null}
        </Link>
        <ModeToggle />
      </header>

      <main
        id="main-content"
        className="relative flex flex-1 items-center justify-center px-4 py-10 sm:px-6"
      >
        {children}
      </main>

      <footer className="text-muted-foreground relative mx-auto w-full max-w-6xl px-4 py-5 text-center text-xs sm:px-6">
        © 2026 {tenant ? tenant.productName : 'College Companion'}
        {tenant ? ' · Powered by College Companion' : ''} · By signing in you agree to our{' '}
        <Link href="/terms" className="hover:text-foreground underline-offset-2 hover:underline">
          terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="hover:text-foreground underline-offset-2 hover:underline">
          privacy policy
        </Link>
        .
      </footer>
    </div>
  )
}
