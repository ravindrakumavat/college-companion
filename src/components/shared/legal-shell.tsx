import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { supportEmail } from '@/lib/site'

// Shared shell for the public legal pages (Phase 4, D3). Draft
// status is stated on every page until legal review — honesty over
// polish, same rule as the marketing site.

export function LegalShell({
  title,
  updated,
  tenant,
  children,
}: {
  title: string
  updated: string
  /** White-label tenant (E3) when read on a college subdomain: the
   * chrome carries the college/product name and its support inbox.
   * The legal text itself still names College Companion as the
   * processor — branding never rewrites who is accountable. */
  tenant?: { collegeName: string; productName: string; supportEmail: string } | null
  children: React.ReactNode
}) {
  const support = tenant?.supportEmail ?? supportEmail()
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <Link href="/" className="flex items-center gap-2.5">
        <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
          <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
        </span>
        <span className="text-sm font-semibold">
          {tenant ? tenant.productName : 'College Companion'}
        </span>
        {tenant ? (
          <span className="text-muted-foreground text-xs">
            for {tenant.collegeName} · Powered by College Companion
          </span>
        ) : null}
      </Link>

      <h1 className="mt-8 text-3xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted-foreground mt-2 text-sm">Last updated: {updated}</p>

      <div className="prose-legal mt-8 space-y-6 text-[15px] leading-relaxed">{children}</div>

      <footer className="text-muted-foreground mt-12 border-t pt-6 text-sm">
        <p>
          Questions or grievances:{' '}
          <a className="underline" href={`mailto:${support}`}>
            {support}
          </a>
        </p>
        <p className="mt-2 flex gap-4">
          <Link href="/privacy" className="hover:text-foreground underline">
            Privacy policy
          </Link>
          <Link href="/terms" className="hover:text-foreground underline">
            Terms of use
          </Link>
        </p>
        <p className="mt-4 text-xs">
          Draft — pending legal review. This document describes current practice and will be
          finalised with counsel before the first paid contract.
        </p>
      </footer>
    </main>
  )
}

export function LegalSection({
  heading,
  children,
}: {
  heading: string
  children: React.ReactNode
}) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{heading}</h2>
      <div className="mt-2 space-y-3">{children}</div>
    </section>
  )
}
