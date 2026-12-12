import type { Metadata } from 'next'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { HelpSearch } from './help-search'
import { supportEmail } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Help centre — College Companion',
  description:
    'Plain-language guides for faculty, college admins and students: attendance, imports, billing, assignments and more.',
}

// Help centre (Phase 5, E2). Public, static content with a
// client-side search filter — no account needed to read how the
// product works before a college signs up.
export default function HelpPage() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
      <Link href="/" className="flex items-center gap-2.5">
        <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
          <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
        </span>
        <span className="text-sm font-semibold">College Companion</span>
      </Link>

      <h1 className="mt-8 text-3xl font-bold tracking-tight">Help centre</h1>
      <p className="text-muted-foreground mt-2 leading-relaxed">
        Short, plain-language guides for faculty, college admins and students. Search for what you
        are trying to do.
      </p>

      <HelpSearch />

      <footer className="text-muted-foreground mt-12 border-t pt-6 text-sm">
        <p>
          Still stuck? Email{' '}
          <a className="underline" href={`mailto:${supportEmail()}`}>
            {supportEmail()}
          </a>{' '}
          or, if your college is not set up yet,{' '}
          <Link href="/request-access" className="underline">
            request a free pilot
          </Link>
          .
        </p>
        <p className="mt-2 flex gap-4">
          <Link href="/privacy" className="hover:text-foreground underline">
            Privacy policy
          </Link>
          <Link href="/terms" className="hover:text-foreground underline">
            Terms of use
          </Link>
          <Link href="/status" className="hover:text-foreground underline">
            Status
          </Link>
        </p>
      </footer>
    </main>
  )
}
