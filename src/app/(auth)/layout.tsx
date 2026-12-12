import * as React from 'react'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { ModeToggle } from '@/components/mode-toggle'
import { accentCssVars } from '@/lib/branding'
import { getTenantBrandingFromHost } from '@/lib/tenant-branding'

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
      {/* Animated gradient backdrop */}
      <div aria-hidden className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,oklch(0.65_0.2_263/0.3),transparent_55%),radial-gradient(circle_at_85%_15%,oklch(0.7_0.15_195/0.25),transparent_55%),radial-gradient(circle_at_70%_85%,oklch(0.6_0.18_300/0.22),transparent_60%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,oklch(0.5_0.05_263/0.06)_1px,transparent_1px),linear-gradient(to_bottom,oklch(0.5_0.05_263/0.06)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)] bg-[size:48px_48px]" />
        <div className="absolute -top-40 left-1/4 h-[420px] w-[420px] animate-pulse rounded-full bg-blue-500/15 blur-3xl" />
        <div className="absolute right-1/4 -bottom-40 h-[480px] w-[480px] animate-pulse rounded-full bg-cyan-500/15 blur-3xl [animation-delay:1.5s]" />
      </div>

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl shadow-sm shadow-blue-500/30">
            <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
          </span>
          <span className="text-sm font-semibold tracking-tight">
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
