import type { Metadata } from 'next'
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'

import { RequestAccessForm } from './request-access-form'

export const metadata: Metadata = {
  title: 'Request access — College Companion',
  description:
    'Colleges can request a free pilot of College Companion: one department, one term, manually reviewed.',
}

// Public college signup request (Phase 5, E2). College-level only —
// students and faculty are invited by their college admin, never
// self-registered. Every request is reviewed manually; approval
// creates the tenant and emails the first admin an activation link.
export default function RequestAccessPage() {
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-6">
      <Link href="/" className="flex items-center gap-2.5">
        <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
          <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
        </span>
        <span className="text-sm font-semibold">College Companion</span>
      </Link>

      <h1 className="mt-8 text-3xl font-bold tracking-tight">
        Bring College Companion to your college
      </h1>
      <p className="text-muted-foreground mt-3 leading-relaxed">
        Tell us about your college and we will review your request manually. Approved colleges start
        with a <strong>free pilot — one department, one term</strong> — so your faculty and students
        can try attendance, assignments, timetable and complaints before you pay anything. Students
        never pay; pricing is a flat yearly fee for the college.
      </p>
      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
        Are you a student or teacher? You do not sign up here — your college admin invites you with
        your college email once your college is set up.
      </p>

      <RequestAccessForm />

      <p className="text-muted-foreground mt-8 text-sm">
        Questions first? Read the{' '}
        <Link href="/help" className="underline">
          help centre
        </Link>
        , our{' '}
        <Link href="/privacy" className="underline">
          privacy policy
        </Link>{' '}
        and{' '}
        <Link href="/terms" className="underline">
          terms of use
        </Link>
        .
      </p>
    </main>
  )
}
