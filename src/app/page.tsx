import type { Metadata } from 'next'
import Link from 'next/link'
import {
  ArrowRight,
  Bell,
  CalendarCheck,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageSquareWarning,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { LandingFaq } from '@/components/marketing/landing-faq'
import { DashboardPreview } from '@/components/marketing/dashboard-preview'
import { PublicFooter, PublicNav } from '@/components/marketing/public-shell'
import { planCards } from '@/lib/pricing'
import { FluidBlob } from '@/components/shared/motion'

// Landing page (Phase 5, E4 honesty pass). Audience: a college
// deciding whether to pilot. Every claim below maps to a shipped
// feature; no counts, ratings, logos or testimonials until a real
// pilot produces them. Original theme/look kept (Ravindra rejected
// rethemes) — content changed, design language did not.

export const metadata: Metadata = {
  title: 'College Companion — attendance, assignments, timetable and complaints for your college',
  description:
    'A campus platform for colleges: attendance, assignments, timetable, notes, complaints, notifications and an AI companion that answers from a student’s own records. Free pilot: one department, one term.',
  openGraph: {
    title: 'College Companion — one workspace for your whole college',
    description:
      'Attendance, assignments, timetable, complaints and an AI companion. Flat yearly pricing per college; students never pay. Free pilot: one department, one term.',
    type: 'website',
  },
}

const faqs = [
  {
    q: 'How does the free pilot work?',
    a: 'One department, one term, free. Request access, we review it manually, and your admin gets an invite to set up departments, import students and publish a timetable with a guided checklist. Every feature is on during the pilot.',
  },
  {
    q: 'What does it cost after the pilot?',
    a: 'A flat yearly fee per college — Core, Plus or Pro depending on features and student limit. Students never pay, and the price does not rise per admission. See the pricing page for current plans.',
  },
  {
    q: 'How do students and faculty get accounts?',
    a: 'Invite-only. Your college admin imports or invites people with their college email; there is no public sign-up, so student data stays inside your college.',
  },
  {
    q: 'Who can see a student’s data?',
    a: 'Only authorised people in that college, scoped by role and department. Grades stay hidden until faculty release them, and the AI companion answers only from the signed-in user’s own records. Details are on the security and privacy pages.',
  },
  {
    q: 'Can faculty mark attendance quickly?',
    a: 'Yes — attendance marking is designed to take under two minutes per lecture, from a phone or laptop. The help centre has a short guide your faculty can follow without training.',
  },
  {
    q: 'What happens to our data if we stop?',
    a: 'Your college owns its data. Users can export their own data any time, and if a plan lapses the college keeps read access — records are never deleted because a payment is late.',
  },
]

const features = [
  {
    icon: CalendarCheck,
    title: 'Attendance',
    description:
      'Faculty mark a lecture in under two minutes. Students see subject-wise percentages and low-attendance alerts; corrections leave an audit trail.',
  },
  {
    icon: ClipboardList,
    title: 'Assignments and grades',
    description:
      'Deadlines, submissions with file uploads, and grading in one place. Grades are visible to students only once faculty release them.',
  },
  {
    icon: CalendarRange,
    title: 'Timetable',
    description:
      'A weekly grid per section with faculty and rooms, plus a personal calendar feed students and staff can subscribe to.',
  },
  {
    icon: FileText,
    title: 'Notes library',
    description:
      'Subject notes shared by faculty, stored privately and downloaded through signed, expiring links.',
  },
  {
    icon: MessageSquareWarning,
    title: 'Complaint desk',
    description:
      'Students raise tickets for hostel, mess, infrastructure and academics. Staff route, reply and resolve against configurable SLAs.',
  },
  {
    icon: Bell,
    title: 'Announcements and notifications',
    description:
      'College and class announcements with in-app, email and push delivery — each user controls their own preferences.',
  },
  {
    icon: Sparkles,
    title: 'AI companion',
    description:
      'Students ask about their own attendance, deadlines and timetable and get answers from their own records only — labelled AI-generated, capped, and switchable off by your admin.',
  },
  {
    icon: ShieldCheck,
    title: 'Admin and reports',
    description:
      'CSV import with plain-language error reports, role-based access for HoDs and admins, attendance and complaint reports, and a full audit trail.',
  },
]

const pilotSteps = [
  {
    n: '1',
    t: 'Request the pilot',
    d: 'Tell us about your college. Every request is reviewed manually — no instant sign-up, no spam tenants.',
  },
  {
    n: '2',
    t: 'Set up one department',
    d: 'Your admin follows a guided checklist: branding, departments, faculty invites, student import, timetable.',
  },
  {
    n: '3',
    t: 'Run it for a term',
    d: 'Faculty mark real attendance, students submit real work. Judge it on a term of actual use before paying anything.',
  },
]

export default function LandingPage() {
  const cards = planCards()

  return (
    <div id="main-content" className="relative flex flex-1 flex-col">
      <PublicNav />

      {/* Hero */}
      <section className="relative mx-auto w-full max-w-7xl px-4 pt-20 pb-16 sm:px-6 sm:pt-32 lg:pt-36">
        <FluidBlob parallax />
        <div className="relative flex flex-col items-center gap-6 text-center">
          <span className="cal-chip animate-fade-in">
            <span className="bg-secondary rounded-md px-1.5 py-0.5 text-[11px] font-semibold tracking-[0.06em] uppercase">
              New
            </span>{' '}
            Free pilot — one department, one term
          </span>
          <h1 className="cal-display animate-heading max-w-5xl">
            Your whole college, in one workspace.
          </h1>
          <p className="cal-lead max-w-2xl">
            College Companion runs attendance, assignments, timetable, notes, complaints and
            notifications for your students and faculty — with an AI companion that answers from a
            student’s own records, and admin tools your office staff can actually use.
          </p>
          <div className="flex w-full flex-col items-stretch justify-center gap-3 pt-2 sm:w-auto sm:flex-row sm:items-center">
            <Link
              href="/request-access"
              className={cn(
                buttonVariants({ size: 'lg' }),
                'h-16 gap-2 rounded-2xl px-9 text-lg sm:h-[72px]',
              )}
            >
              Request the free pilot <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/pricing"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'h-16 rounded-2xl px-9 text-lg sm:h-[72px]',
              )}
            >
              See pricing
            </Link>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-4 text-sm">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-neutral-500" /> Flat yearly fee per college
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-neutral-500" /> Students never pay
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-neutral-500" /> Invite-only accounts, your
              data stays yours
            </span>
          </div>
        </div>
      </section>

      {/* Dashboard preview */}
      <section id="preview" className="mx-auto w-full max-w-7xl px-4 pb-20 sm:px-6">
        <DashboardPreview />
        <p className="text-muted-foreground mt-4 text-center text-xs">
          Illustrative preview with sample data — your college sees its own records after sign-in.
        </p>
      </section>

      {/* Features */}
      <section id="features" className="bg-muted border-y">
        <div className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
          <div className="mx-auto max-w-3xl text-center">
            <p className="cal-eyebrow">What ships today</p>
            <h2 className="cal-h2 mt-4">The daily work of a college, covered.</h2>
            <p className="cal-lead mt-5">
              Every module below is live in the product. During the pilot all of them are switched
              on, so you judge the real thing — not a brochure.
            </p>
          </div>
          <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="animate-rise border-border bg-card shadow-card hover:shadow-card-hover rounded-3xl border p-8 transition-[transform,box-shadow,border-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:border-neutral-300 dark:hover:border-neutral-600"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-[-0.01em]">{title}</h3>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pilot */}
      <section className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="cal-eyebrow">The pilot</p>
            <h2 className="cal-h2 mt-4">
              Prove it in one department before you pay for the college.
            </h2>
            <p className="cal-lead mt-5 max-w-xl">
              We are in pilot stage and say so plainly: no customer logos, no invented numbers. One
              department runs College Companion for a full term, free, with every feature on. If
              faculty actually mark attendance in it and students actually use it, you will know —
              and so will we.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/request-access"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'h-16 gap-2 rounded-2xl px-9 text-lg sm:h-[72px]',
                )}
              >
                Request the pilot <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/help"
                className={cn(
                  buttonVariants({ variant: 'outline', size: 'lg' }),
                  'h-16 rounded-2xl px-9 text-lg sm:h-[72px]',
                )}
              >
                Read the help centre
              </Link>
            </div>
          </div>

          <div className="border-border bg-card rounded-3xl border p-8">
            <ol className="relative space-y-5">
              {pilotSteps.map((s) => (
                <li key={s.n} className="flex gap-3">
                  <span className="bg-primary text-primary-foreground flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                    {s.n}
                  </span>
                  <div>
                    <p className="text-base font-semibold tracking-[-0.01em]">{s.t}</p>
                    <p className="text-muted-foreground text-base leading-relaxed">{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Pricing teaser */}
      <section className="bg-muted border-y">
        <div className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
          <div className="mx-auto max-w-3xl text-center">
            <p className="cal-eyebrow">Pricing</p>
            <h2 className="cal-h2 mt-4">Flat yearly pricing. Students never pay.</h2>
            <p className="cal-lead mt-5">
              One fee for the whole college, GST invoice included. Compare every feature on the{' '}
              <Link href="/pricing" className="underline">
                pricing page
              </Link>
              .
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {cards.map((card, i) => (
              <div
                key={card.id}
                className={cn(
                  'rounded-3xl border p-8 text-left',
                  i === 1
                    ? 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'
                    : 'border-border bg-card',
                )}
              >
                <p className="cal-eyebrow">{card.name}</p>
                <p className="mt-3 text-5xl font-semibold tracking-[-0.03em]">{card.priceLabel}</p>
                <p
                  className={cn(
                    'mt-2 text-base',
                    i === 1 ? 'text-neutral-400 dark:text-neutral-500' : 'text-muted-foreground',
                  )}
                >
                  {card.periodLabel} · {card.studentCapLabel}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security summary */}
      <section className="mx-auto w-full max-w-7xl px-4 py-24 sm:px-6 sm:py-32">
        <div className="mx-auto max-w-3xl text-center">
          <p className="cal-eyebrow">Security &amp; privacy</p>
          <h2 className="cal-h2 mt-4">Built for an IT head’s questions.</h2>
          <p className="cal-lead mt-5">
            Tenant isolation tested in CI, two-factor authentication required for staff, audit
            trails on sensitive changes, DPDP roles with your college as Data Fiduciary, and data
            export built in. What we have not done yet — certifications, penetration test — is
            stated just as plainly.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/security"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'h-16 rounded-2xl px-9 text-lg sm:h-[72px]',
              )}
            >
              Read the security page
            </Link>
            <Link href="/status" className={cn(buttonVariants({ variant: 'ghost', size: 'lg' }))}>
              Live status
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto w-full max-w-7xl px-4 pb-24 sm:px-6 sm:pb-32">
        <div className="max-w-2xl">
          <p className="cal-eyebrow">FAQ</p>
          <h2 className="cal-h2 mt-4">Questions colleges ask first.</h2>
        </div>
        <div className="mt-10">
          <LandingFaq items={faqs} />
        </div>
      </section>

      {/* CTA */}
      <section className="border-t">
        <div className="mx-auto w-full max-w-7xl px-4 py-24 text-center sm:px-6 sm:py-32">
          <h2 className="cal-h2 mx-auto max-w-3xl">
            Bring College Companion to one department this term.
          </h2>
          <p className="cal-lead mx-auto mt-5 max-w-xl">
            Free for the pilot term, reviewed manually, set up with a guided checklist. Students and
            faculty are invited by your admin — nobody self-registers.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/request-access"
              className={cn(
                buttonVariants({ size: 'lg' }),
                'h-16 gap-2 rounded-2xl px-9 text-lg sm:h-[72px]',
              )}
            >
              Request the free pilot <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/help"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'lg' }),
                'h-16 rounded-2xl px-9 text-lg sm:h-[72px]',
              )}
            >
              Help centre
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  )
}
