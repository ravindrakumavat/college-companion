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
  GraduationCap,
  MessageSquareWarning,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { ModeToggle } from '@/components/mode-toggle'
import { cn } from '@/lib/utils'
import { LandingFaq } from '@/components/marketing/landing-faq'
import { DashboardPreview } from '@/components/marketing/dashboard-preview'
import { PUBLIC_FOOTER_LINKS } from '@/components/marketing/public-shell'
import { planCards } from '@/lib/pricing'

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
      {/* Backdrop glow (original theme) */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-32 left-1/2 h-[480px] w-[680px] -translate-x-1/2 rounded-full bg-blue-500/15 blur-3xl" />
        <div className="absolute top-[60vh] -right-40 h-[420px] w-[420px] rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="absolute top-[120vh] -left-40 h-[420px] w-[420px] rounded-full bg-violet-500/10 blur-3xl" />
      </div>

      {/* Floating navbar */}
      <header className="sticky top-3 z-40 mx-auto mt-3 w-full max-w-6xl px-3 sm:px-6">
        <div className="border-border/60 bg-background/70 supports-[backdrop-filter]:bg-background/60 flex h-14 items-center justify-between rounded-2xl border px-3 shadow-sm backdrop-blur-xl sm:px-5">
          <Link href="/" className="flex items-center gap-2">
            <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl shadow-sm shadow-blue-500/20">
              <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <span className="text-sm font-semibold tracking-tight">College Companion</span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm md:flex" aria-label="Public pages">
            <a
              href="#features"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Features
            </a>
            <Link
              href="/pricing"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Pricing
            </Link>
            <Link
              href="/security"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Security
            </Link>
            <Link
              href="/help"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Help
            </Link>
          </nav>
          <div className="flex items-center gap-2">
            <ModeToggle />
            <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
              Sign in
            </Link>
            <Link href="/request-access" className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
              Request a pilot <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto w-full max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24 lg:pt-28">
        <div className="flex flex-col items-center gap-6 text-center">
          <Badge
            variant="secondary"
            className="border-primary/20 bg-primary/10 text-primary rounded-full border px-3 py-1 text-xs font-medium"
          >
            <Sparkles className="mr-1.5 h-3 w-3" /> Free pilot — one department, one term
          </Badge>
          <h1 className="from-foreground via-foreground to-foreground/70 max-w-4xl bg-gradient-to-br bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-5xl md:text-6xl lg:text-7xl">
            Your whole college, in one workspace.
          </h1>
          <p className="text-muted-foreground max-w-2xl text-base sm:text-lg">
            College Companion runs attendance, assignments, timetable, notes, complaints and
            notifications for your students and faculty — with an AI companion that answers from a
            student’s own records, and admin tools your office staff can actually use.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/request-access"
              className={cn(buttonVariants({ size: 'lg' }), 'shadow-primary/30 gap-1.5 shadow-lg')}
            >
              Request the free pilot <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/pricing"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
            >
              See pricing
            </Link>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-4 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Flat yearly fee per college
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Students never pay
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Invite-only accounts, your
              data stays yours
            </span>
          </div>
        </div>
      </section>

      {/* Dashboard preview */}
      <section id="preview" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <DashboardPreview />
        <p className="text-muted-foreground mt-4 text-center text-xs">
          Illustrative preview with sample data — your college sees its own records after sign-in.
        </p>
      </section>

      {/* Features */}
      <section id="features" className="bg-muted/30 border-y">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              What ships today
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              The daily work of a college, covered.
            </h2>
            <p className="text-muted-foreground mt-3 text-base">
              Every module below is live in the product. During the pilot all of them are switched
              on, so you judge the real thing — not a brochure.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className="group border-border/60 bg-card hover:border-primary/30 hover:shadow-primary/5 relative overflow-hidden rounded-2xl border p-6 transition-all hover:-translate-y-0.5 hover:shadow-xl"
              >
                <div className="from-primary/10 absolute -top-12 -right-12 h-28 w-28 rounded-full bg-gradient-to-br to-transparent opacity-0 blur-2xl transition-opacity group-hover:opacity-100" />
                <div className="bg-primary/10 text-primary ring-primary/15 relative flex h-11 w-11 items-center justify-center rounded-xl ring-1">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="relative mt-4 text-lg font-semibold tracking-tight">{title}</h3>
                <p className="text-muted-foreground relative mt-2 text-sm leading-relaxed">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pilot */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              The pilot
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Prove it in one department before you pay for the college.
            </h2>
            <p className="text-muted-foreground mt-3 max-w-xl text-base leading-relaxed">
              We are in pilot stage and say so plainly: no customer logos, no invented numbers. One
              department runs College Companion for a full term, free, with every feature on. If
              faculty actually mark attendance in it and students actually use it, you will know —
              and so will we.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/request-access"
                className={cn(buttonVariants({ size: 'lg' }), 'gap-1.5')}
              >
                Request the pilot <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/help" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
                Read the help centre
              </Link>
            </div>
          </div>

          <div className="border-border/60 bg-card relative overflow-hidden rounded-3xl border p-6 shadow-xl">
            <div className="absolute -top-20 -right-16 h-48 w-48 rounded-full bg-blue-500/15 blur-3xl" />
            <div className="absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl" />
            <ol className="relative space-y-5">
              {pilotSteps.map((s) => (
                <li key={s.n} className="flex gap-3">
                  <span className="bg-primary/10 text-primary ring-primary/15 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ring-1">
                    {s.n}
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{s.t}</p>
                    <p className="text-muted-foreground text-sm leading-relaxed">{s.d}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* Pricing teaser */}
      <section className="bg-muted/30 border-y">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">Pricing</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              Flat yearly pricing. Students never pay.
            </h2>
            <p className="text-muted-foreground mt-3 text-base">
              One fee for the whole college, GST invoice included. Compare every feature on the{' '}
              <Link href="/pricing" className="underline">
                pricing page
              </Link>
              .
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {cards.map((card) => (
              <div
                key={card.id}
                className="border-border/60 bg-card rounded-2xl border p-6 text-center"
              >
                <p className="text-sm font-semibold tracking-wide uppercase">{card.name}</p>
                <p className="mt-2 text-3xl font-semibold tracking-tight">{card.priceLabel}</p>
                <p className="text-muted-foreground mt-1 text-sm">
                  {card.periodLabel} · {card.studentCapLabel}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Security summary */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-primary text-xs font-semibold tracking-widest uppercase">
            Security &amp; privacy
          </p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Built for an IT head’s questions.
          </h2>
          <p className="text-muted-foreground mt-3 text-base leading-relaxed">
            Tenant isolation tested in CI, two-factor authentication required for staff, audit
            trails on sensitive changes, DPDP roles with your college as Data Fiduciary, and data
            export built in. What we have not done yet — certifications, penetration test — is
            stated just as plainly.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/security"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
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
      <section id="faq" className="mx-auto w-full max-w-3xl px-4 pb-20 sm:px-6">
        <div className="text-center">
          <p className="text-primary text-xs font-semibold tracking-widest uppercase">FAQ</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Questions colleges ask first.
          </h2>
        </div>
        <div className="mt-10">
          <LandingFaq items={faqs} />
        </div>
      </section>

      {/* CTA */}
      <section className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 text-center sm:px-6">
          <h2 className="mx-auto max-w-2xl text-3xl font-semibold tracking-tight sm:text-4xl">
            Bring College Companion to one department this term.
          </h2>
          <p className="text-muted-foreground mx-auto mt-3 max-w-xl text-base">
            Free for the pilot term, reviewed manually, set up with a guided checklist. Students and
            faculty are invited by your admin — nobody self-registers.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/request-access" className={cn(buttonVariants({ size: 'lg' }), 'gap-1.5')}>
              Request the free pilot <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/help" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}>
              Help centre
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center">
          <div className="flex items-center gap-2.5">
            <span className="bg-primary text-primary-foreground flex h-8 w-8 items-center justify-center rounded-xl">
              <GraduationCap className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold">College Companion</p>
              <p className="text-muted-foreground text-xs">
                In pilot stage — features and pricing describe what ships today.
              </p>
            </div>
          </div>
          <nav
            aria-label="Public pages"
            className="text-muted-foreground flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"
          >
            {PUBLIC_FOOTER_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="hover:text-foreground">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  )
}
