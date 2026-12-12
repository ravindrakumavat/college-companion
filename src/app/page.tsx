'use client'

import * as React from 'react'
import { useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileText,
  GraduationCap,
  MessageSquareWarning,
  Sparkles,
  Bell,
  CalendarRange,
  ShieldCheck,
  Smartphone,
  Zap,
  Mail,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ModeToggle } from '@/components/mode-toggle'
import { cn } from '@/lib/utils'
import { LandingFaq } from '@/components/marketing/landing-faq'
import { DashboardPreview } from '@/components/marketing/dashboard-preview'

// Landing-page FAQ copy (was in the deleted mock-data module).
const faqs = [
  {
    q: 'Do I need separate logins for each module?',
    a: 'No. One college account unlocks every section — attendance, assignments, complaints, timetable and more.',
  },
  {
    q: 'Will my college see my data?',
    a: 'Only your authorised faculty and admin staff see academic data. Personal preferences stay on your device.',
  },
  {
    q: 'Can I use this on my phone?',
    a: 'Absolutely. The entire experience is responsive and works beautifully from 360px upwards.',
  },
  {
    q: 'Is there a dark mode?',
    a: 'Yes — light, dark and system-aware modes ship by default. Toggle from the topbar in any page.',
  },
  {
    q: 'How fresh is my attendance data?',
    a: 'Attendance is updated when your faculty marks it in the app, and you can refresh the page any time to see the latest records.',
  },
]

const features = [
  {
    icon: CalendarCheck,
    title: 'Attendance tracking',
    description:
      'Subject-wise percentages, low attendance alerts and a visual progress trail across the semester.',
  },
  {
    icon: ClipboardList,
    title: 'Assignments',
    description:
      'See deadlines, submit work and track grades — all in one calm, focused workspace.',
  },
  {
    icon: FileText,
    title: 'Notes library',
    description:
      'Upload, share and search subject notes. PDFs, slides and docs in a single, organised place.',
  },
  {
    icon: MessageSquareWarning,
    title: 'Complaint desk',
    description:
      'Raise tickets for hostel, mess, infrastructure and academics. Watch each one move from open to resolved.',
  },
  {
    icon: CalendarRange,
    title: 'Smart timetable',
    description:
      'A weekly grid that knows your faculty, rooms and breaks — and looks beautiful on every device.',
  },
  {
    icon: Bell,
    title: 'Notifications',
    description:
      'Exam reminders, complaint replies and college announcements, gently surfaced when they matter.',
  },
]

const benefits = [
  {
    icon: ShieldCheck,
    label: 'Private by default',
    text: 'Your academic data stays inside your college. No third-party tracking.',
  },
  {
    icon: Smartphone,
    label: 'Works on every device',
    text: 'Mobile-first design that scales gracefully to large screens.',
  },
  {
    icon: Zap,
    label: 'Fast and quiet',
    text: 'No noisy notifications. Skeleton loading. Calm animations.',
  },
  {
    icon: Sparkles,
    label: 'Built for students',
    text: 'Designed with students, not for them. Real flows, real names.',
  },
]

export default function LandingPage() {
  const [contact, setContact] = useState({ name: '', college: '', email: '', message: '' })
  const [submitting, setSubmitting] = useState(false)

  const submitContact = (e: React.FormEvent) => {
    e.preventDefault()
    if (!contact.name.trim() || !contact.email.trim() || !contact.college.trim()) {
      toast.error('Please fill in your name, college and email.')
      return
    }
    setSubmitting(true)
    setTimeout(() => {
      setSubmitting(false)
      setContact({ name: '', college: '', email: '', message: '' })
      toast.success('Thanks! Our team will reach out within 24 hours.')
    }, 700)
  }

  return (
    <div id="main-content" className="relative flex flex-1 flex-col">
      {/* Backdrop glow */}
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
          <nav className="hidden items-center gap-6 text-sm md:flex">
            <a
              href="#features"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Features
            </a>
            <a
              href="#preview"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              Dashboard
            </a>
            <a
              href="#faq"
              className="text-muted-foreground hover:text-foreground transition-colors"
            >
              FAQ
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <ModeToggle />
            <Link href="/login" className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
              Log in
            </Link>
            <Link href="/register" className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
              Get started <ArrowRight className="h-3.5 w-3.5" />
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
            <Sparkles className="mr-1.5 h-3 w-3" /> New: AI study companion
          </Badge>
          <h1 className="from-foreground via-foreground to-foreground/70 max-w-4xl bg-gradient-to-br bg-clip-text text-4xl font-semibold tracking-tight text-transparent sm:text-5xl md:text-6xl lg:text-7xl">
            Your campus, beautifully organised.
          </h1>
          <p className="text-muted-foreground max-w-2xl text-base sm:text-lg">
            Attendance, assignments, complaints, timetable and notes — every part of student life in
            one calm, modern workspace. Built for the way you actually study.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/dashboard"
              className={cn(buttonVariants({ size: 'lg' }), 'shadow-primary/30 gap-1.5 shadow-lg')}
            >
              Open the dashboard <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="#preview"
              className={cn(buttonVariants({ variant: 'outline', size: 'lg' }))}
            >
              See it in action
            </Link>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-4 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> No setup required
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Works on phone, tablet and
              laptop
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> Light & dark mode
            </span>
          </div>
        </div>
      </section>

      {/* Dashboard preview */}
      <section id="preview" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6">
        <DashboardPreview />
      </section>

      {/* Features */}
      <section id="features" className="bg-muted/30 border-y">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              Everything you need
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              One companion. Every part of campus life.
            </h2>
            <p className="text-muted-foreground mt-3 text-base">
              Six tightly-built modules that talk to each other — so you stop juggling tabs and
              focus on what matters.
            </p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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

      {/* Benefits */}
      <section className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-primary text-xs font-semibold tracking-widest uppercase">
              Why it works
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
              The calm campus tool you wish you had in first year.
            </h2>
            <p className="text-muted-foreground mt-3 max-w-xl text-base">
              Designed around real student routines. Every detail earns its place — including the
              silences.
            </p>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {benefits.map((b) => (
                <div key={b.label} className="flex gap-3">
                  <span className="bg-primary/10 text-primary ring-primary/15 mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1">
                    <b.icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{b.label}</p>
                    <p className="text-muted-foreground text-sm leading-relaxed">{b.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-border/60 bg-card relative overflow-hidden rounded-3xl border p-6 shadow-xl">
            <div className="absolute -top-20 -right-16 h-48 w-48 rounded-full bg-blue-500/15 blur-3xl" />
            <div className="absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl" />
            <div className="relative">
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Built for students, with students
              </p>
              <h3 className="mt-2 text-xl font-semibold tracking-tight">
                One workspace for your whole student life.
              </h3>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                Attendance, assignments, notes, complaints, timetable and notifications — brought
                together so you stop juggling tabs and spreadsheets and focus on studying.
              </p>
              <ol className="mt-5 space-y-4">
                {[
                  {
                    n: '1',
                    t: 'Sign in with your college account',
                    d: 'One account unlocks every module — no separate logins.',
                  },
                  {
                    n: '2',
                    t: 'See your day at a glance',
                    d: 'Classes, deadlines and notices, in one calm dashboard.',
                  },
                  {
                    n: '3',
                    t: 'Submit, track and stay on top',
                    d: 'Hand in work, follow a complaint ticket, and check attendance whenever you need to.',
                  },
                ].map((s) => (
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
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto w-full max-w-3xl px-4 py-20 sm:px-6">
        <div className="text-center">
          <p className="text-primary text-xs font-semibold tracking-widest uppercase">FAQ</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Quick answers, before you sign up.
          </h2>
        </div>
        <div className="mt-10">
          <LandingFaq items={faqs} />
        </div>
      </section>

      {/* Contact / CTA */}
      <section id="contact" className="border-t">
        <div className="mx-auto w-full max-w-6xl px-4 py-20 sm:px-6">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-primary text-xs font-semibold tracking-widest uppercase">
                Get in touch
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                Bring College Companion to your campus.
              </h2>
              <p className="text-muted-foreground mt-3 max-w-lg text-base">
                We work directly with student councils and IT teams. Tell us about your college and
                we will schedule a 30-minute walkthrough.
              </p>
              <div className="text-muted-foreground mt-6 flex items-center gap-2 text-sm">
                <Mail className="h-4 w-4" />
                <a
                  href="mailto:hello@collegecompanion.app"
                  className="hover:text-foreground transition-colors"
                >
                  hello@collegecompanion.app
                </a>
              </div>
            </div>
            <form
              onSubmit={submitContact}
              className="border-border/60 bg-card grid gap-3 rounded-2xl border p-6 shadow-sm"
            >
              <div className="grid gap-2">
                <Label htmlFor="name">Your name</Label>
                <Input
                  id="name"
                  placeholder="Aarav Mehta"
                  value={contact.name}
                  onChange={(e) => setContact((c) => ({ ...c, name: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="college">College / institute</Label>
                <Input
                  id="college"
                  placeholder="VESIT Mumbai"
                  value={contact.college}
                  onChange={(e) => setContact((c) => ({ ...c, college: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="you@college.edu.in"
                  value={contact.email}
                  onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="message">A little about your needs</Label>
                <Textarea
                  id="message"
                  rows={3}
                  placeholder="We would love to roll this out for our 1,200 CS students this semester…"
                  value={contact.message}
                  onChange={(e) => setContact((c) => ({ ...c, message: e.target.value }))}
                />
              </div>
              <Button type="submit" className="mt-1 w-full sm:w-auto" disabled={submitting}>
                {submitting ? 'Sending…' : 'Request a walkthrough'}
              </Button>
            </form>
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
                © 2026 — Built with care for students.
              </p>
            </div>
          </div>
          <div className="text-muted-foreground flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <a href="#features" className="hover:text-foreground transition-colors">
              Features
            </a>
            <a href="#preview" className="hover:text-foreground transition-colors">
              Dashboard
            </a>
            <a href="#faq" className="hover:text-foreground transition-colors">
              FAQ
            </a>
            <Link href="/login" className="hover:text-foreground transition-colors">
              Log in
            </Link>
            <Link href="/register" className="hover:text-foreground transition-colors">
              Sign up
            </Link>
            <Link href="/request-access" className="hover:text-foreground transition-colors">
              For colleges
            </Link>
            <Link href="/help" className="hover:text-foreground transition-colors">
              Help
            </Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
            <Link href="/status" className="hover:text-foreground transition-colors">
              Status
            </Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
