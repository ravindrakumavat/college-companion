import Link from 'next/link'
import { ArrowRight, GraduationCap } from 'lucide-react'

import { cn } from '@/lib/utils'

// Shared chrome for the public pages, in Cal.com's design language
// (Ravindra's direction, 2026-12-15): floating solid nav bar with
// hairline border, ghost-pill links, inverted primary button,
// footer link columns over a giant clipped wordmark. No glass,
// no colour — highlight by inversion only.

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

const FOOTER_COLUMNS = [
  {
    heading: 'Product',
    links: [
      { href: '/#features', label: 'Features' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/request-access', label: 'Request a pilot' },
      { href: '/status', label: 'Status' },
    ],
  },
  {
    heading: 'Resources',
    links: [
      { href: '/help', label: 'Help centre' },
      { href: '/security', label: 'Security' },
      { href: '/login', label: 'Sign in' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { href: '/privacy', label: 'Privacy policy' },
      { href: '/terms', label: 'Terms of use' },
    ],
  },
] as const

export function PublicLogo() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="bg-primary text-primary-foreground flex h-9 w-9 items-center justify-center rounded-[10px]">
        <GraduationCap className="h-4.5 w-4.5" strokeWidth={2.2} />
      </span>
      <span className="text-base font-semibold tracking-[-0.02em]">College Companion</span>
    </Link>
  )
}

/** Footer link row reused by help/legal/status/request-access. */
export function PublicFooterLinks({ className }: { className?: string }) {
  return (
    <nav aria-label="Public pages" className={cn('flex flex-wrap gap-x-5 gap-y-2', className)}>
      {PUBLIC_FOOTER_LINKS.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="hover:text-foreground underline-offset-4 transition-colors duration-150 hover:underline"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  )
}

/** Cal-style floating nav: inset solid bar, r16, hairline border,
 * ghost-pill links centre, Sign in ghost + inverted primary right. */
export function PublicNav() {
  return (
    <header className="sticky top-3 z-40 mx-auto mt-3 w-full max-w-7xl px-3 sm:px-6">
      <div className="border-border bg-card flex h-16 items-center justify-between gap-3 rounded-2xl border pr-3 pl-4 sm:pl-5">
        <PublicLogo />
        <nav aria-label="Public pages" className="hidden items-center gap-1 md:flex">
          {PUBLIC_NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-muted-foreground hover:bg-secondary hover:text-foreground rounded-[10px] px-3.5 py-2 text-base font-medium transition-colors duration-150"
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <Link
            href="/login"
            className="hover:bg-secondary rounded-[10px] px-3.5 py-2.5 text-base font-medium transition-colors duration-150"
          >
            Sign in
          </Link>
          <Link
            href="/request-access"
            className="bg-primary text-primary-foreground inline-flex h-11 items-center gap-1.5 rounded-[10px] px-5 text-[15px] font-medium whitespace-nowrap transition-colors duration-150 hover:bg-neutral-700 dark:hover:bg-neutral-200"
          >
            <span className="hidden sm:inline">Request a pilot</span>
            <span className="sm:hidden">Pilot</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  )
}

/** Footer: link columns, honest pilot note, giant clipped wordmark. */
export function PublicFooter() {
  return (
    <footer className="overflow-hidden border-t">
      <div className="mx-auto w-full max-w-7xl px-4 pt-16 sm:px-6">
        <div className="grid gap-12 pb-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
          <div>
            <PublicLogo />
            <p className="text-muted-foreground mt-5 max-w-sm text-[15px] leading-relaxed">
              College Companion is in pilot stage. Pricing and features on this site describe what
              ships today; there are no customer counts or testimonials to show yet, so we do not
              invent any.
            </p>
          </div>
          {FOOTER_COLUMNS.map((col) => (
            <nav key={col.heading} aria-label={col.heading}>
              <p className="cal-eyebrow">{col.heading}</p>
              <ul className="mt-4 space-y-1">
                {col.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="hover:text-foreground inline-block py-1 text-base text-neutral-600 transition-colors duration-150 dark:text-neutral-300"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <p
          aria-hidden="true"
          className="-mb-[0.23em] text-center text-[13.5vw] leading-none font-semibold tracking-[-0.04em] whitespace-nowrap text-neutral-100 select-none dark:text-neutral-900"
        >
          College Companion
        </p>
      </div>
    </footer>
  )
}

/** Header + footer wrapper for the public pages. */
export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <PublicNav />
      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6">
        {children}
      </main>
      <PublicFooter />
    </div>
  )
}
