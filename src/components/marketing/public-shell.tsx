import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { cn } from '@/lib/utils'

// Shared chrome for the public pages (Phase 5, E4): one nav and
// one footer link set everywhere, so pricing/security/help/legal
// never drift apart. Same visual language as the landing page and
// the original theme — no retheme.

export const PUBLIC_NAV_LINKS = [
  { href: '/#features', label: 'Features' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/security', label: 'Security' },
  { href: '/help', label: 'Help' },
] as const

export const PUBLIC_FOOTER_LINKS = [
  { href: '/pricing', label: 'Pricing' },
  { href: '/security', label: 'Security' },
  { href: '/help', label: 'Help centre' },
  { href: '/request-access', label: 'Request a pilot' },
  { href: '/privacy', label: 'Privacy policy' },
  { href: '/terms', label: 'Terms of use' },
  { href: '/status', label: 'Status' },
  { href: '/login', label: 'Sign in' },
] as const

export function PublicLogo() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
        <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
      </span>
      <span className="text-sm font-semibold tracking-tight">College Companion</span>
    </Link>
  )
}

/** Footer link row reused by help/legal/status/request-access. */
export function PublicFooterLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Public pages" className={cn('flex flex-wrap gap-x-5 gap-y-2', className)}>
      {PUBLIC_FOOTER_LINKS.map((link) => (
        <Link key={link.href} href={link.href} className="hover:text-foreground underline">
          {link.label}
        </Link>
      ))}
    </nav>
  )
}

/** Header + footer wrapper for the newer public pages
 * (/pricing, /security). Older pages keep their own layout and
 * adopt PublicFooterLinks only. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <PublicLogo />
          <nav aria-label="Public pages" className="hidden items-center gap-6 text-sm md:flex">
            {PUBLIC_NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/login" className="text-muted-foreground hover:text-foreground">
              Sign in
            </Link>
            <Link
              href="/request-access"
              className="bg-primary text-primary-foreground rounded-lg px-3 py-1.5 font-medium transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300"
            >
              Request a pilot
            </Link>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-12 sm:px-6">
        {children}
      </main>

      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-10 sm:px-6">
          <PublicLogo />
          <PublicFooterLinks className="text-muted-foreground text-sm" />
          <p className="text-muted-foreground text-xs">
            College Companion is in pilot stage. Pricing and features on this site describe what
            ships today; there are no customer counts or testimonials to show yet, so we do not
            invent any.
          </p>
        </div>
      </footer>
    </div>
  )
}
