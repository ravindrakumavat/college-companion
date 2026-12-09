'use client'

import * as React from 'react'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  ArrowRight,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  Clock,
  FileText,
  GraduationCap,
  MessageSquareWarning,
  Pin,
  Plus,
  Sparkles,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import {
  announcements,
  assignments,
  exams,
  student,
  subjects,
  tasks as initialTasks,
} from '@/lib/mock-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { PerformanceChart } from '@/components/dashboard/performance-chart'
import { useCompanion } from '@/components/shell/companion-provider'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

function pct(a: number, t: number) {
  return Math.round((a / t) * 100)
}

const overallAttendance = (() => {
  const att = subjects.reduce((s, x) => s + x.attended, 0)
  const total = subjects.reduce((s, x) => s + x.total, 0)
  return Math.round((att / total) * 100)
})()

const pendingCount = assignments.filter((a) => a.status === 'pending').length
const overdueCount = assignments.filter((a) => a.status === 'overdue').length

const quickActions = [
  {
    label: 'Submit assignment',
    icon: ClipboardCheck,
    href: '/assignments',
    tint: 'from-blue-500/15 text-blue-600 dark:text-blue-400',
  },
  {
    label: 'Mark attendance',
    icon: CalendarCheck,
    href: '/attendance',
    tint: 'from-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  {
    label: 'Upload notes',
    icon: FileText,
    href: '/notes',
    tint: 'from-violet-500/15 text-violet-600 dark:text-violet-400',
  },
  {
    label: 'Raise complaint',
    icon: MessageSquareWarning,
    href: '/complaints',
    tint: 'from-amber-500/15 text-amber-600 dark:text-amber-400',
  },
]

export default function DashboardPage() {
  const router = useRouter()
  const companion = useCompanion()
  const [tasks, setTasks] = useState(initialTasks)

  const toggleTask = (id: string) => {
    setTasks((arr) =>
      arr.map((t) => {
        if (t.id !== id) return t
        const next = { ...t, done: !t.done }
        toast.success(next.done ? `Marked “${t.title}” as done` : `Reopened “${t.title}”`)
        return next
      }),
    )
  }

  const upcoming = assignments
    .filter((a) => a.status === 'pending')
    .slice()
    .sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate))
    .slice(0, 3)

  const upcomingExam = exams[0]
  const examDate = new Date(upcomingExam.date)
  const today = new Date('2026-05-17')
  const daysToExam = Math.max(0, Math.ceil((+examDate - +today) / 86400000))

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Welcome back, ${student.name.split(' ')[0]}`}
        title="Here is your day at a glance"
        description="A snapshot of your attendance, deadlines and what is coming up next on campus."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => companion.setOpen(true)}
            >
              <Sparkles className="h-3.5 w-3.5" /> Ask companion
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button size="sm" className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" /> Quick action
                  </Button>
                }
              />
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Create something</DropdownMenuLabel>
                <DropdownMenuItem onClick={() => router.push('/assignments')}>
                  <ClipboardCheck className="h-4 w-4" /> Submit assignment
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/attendance')}>
                  <CalendarCheck className="h-4 w-4" /> Mark attendance
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/notes')}>
                  <FileText className="h-4 w-4" /> Upload notes
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => router.push('/complaints')}>
                  <MessageSquareWarning className="h-4 w-4" /> Raise complaint
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => companion.setOpen(true)}>
                  <Sparkles className="h-4 w-4" /> Ask Companion
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {/* Stat row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Overall attendance"
          value={`${overallAttendance}%`}
          icon={CalendarCheck}
          trend={{ value: '+3.2%', positive: true }}
          hint={`${subjects.reduce((s, x) => s + x.attended, 0)} of ${subjects.reduce((s, x) => s + x.total, 0)} classes`}
          accent="blue"
          delay={0}
        />
        <StatCard
          label="Current GPA"
          value={student.gpa}
          icon={GraduationCap}
          trend={{ value: '+0.18', positive: true }}
          hint={`Rank #${student.rank} of ${student.totalStudents}`}
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Pending assignments"
          value={pendingCount}
          icon={ClipboardList}
          trend={{ value: `${overdueCount} overdue`, positive: false }}
          hint="Across all subjects"
          accent="amber"
          delay={0.1}
        />
        <StatCard
          label="Days to next exam"
          value={daysToExam}
          icon={Clock}
          hint={`${upcomingExam.subject} · ${upcomingExam.time}`}
          accent="rose"
          delay={0.15}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Performance card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-2"
        >
          <GlassCard className="p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Performance overview
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight">
                  Attendance vs Assessment score
                </h2>
              </div>
              <div className="bg-muted/60 flex items-center gap-1 rounded-lg p-0.5 text-xs">
                {['8 weeks', 'Semester', 'Year'].map((label, i) => (
                  <button
                    key={label}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium transition-colors',
                      i === 0
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt-4">
              <PerformanceChart />
            </div>
          </GlassCard>
        </motion.div>

        {/* Quick actions */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <GlassCard className="h-full p-5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Quick actions
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Jump into work</h2>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {quickActions.map((q) => (
                <Link
                  key={q.label}
                  href={q.href}
                  className="group hover:border-primary/30 hover:bg-primary/5 border-border/60 relative flex flex-col gap-2 overflow-hidden rounded-xl border p-3 transition-all"
                >
                  <span
                    className={cn(
                      'flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br ring-1 ring-black/[0.04] dark:ring-white/[0.06]',
                      q.tint,
                    )}
                  >
                    <q.icon className="h-4 w-4" />
                  </span>
                  <span className="text-sm leading-tight font-medium">{q.label}</span>
                  <ArrowRight className="text-muted-foreground absolute top-3 right-3 h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
            </div>
            <Separator className="my-4" />
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Today’s tasks
            </p>
            <ul className="mt-2 space-y-2">
              {tasks.slice(0, 4).map((t) => (
                <li key={t.id} className="flex items-start gap-2 text-sm">
                  <button
                    type="button"
                    onClick={() => toggleTask(t.id)}
                    aria-label={
                      t.done ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`
                    }
                    className={cn(
                      'hover:border-primary mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border transition-colors',
                      t.done ? 'bg-primary border-primary' : 'border-muted-foreground/40',
                    )}
                  >
                    {t.done ? (
                      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 text-white">
                        <path
                          d="M2 6.5l2.5 2.5L10 3"
                          stroke="currentColor"
                          strokeWidth="2"
                          fill="none"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    ) : null}
                  </button>
                  <div className="flex-1 leading-tight">
                    <p className={cn(t.done && 'text-muted-foreground line-through')}>{t.title}</p>
                    <p className="text-muted-foreground text-xs">{t.due}</p>
                  </div>
                  <span
                    className={cn(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize',
                      t.priority === 'high' && 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
                      t.priority === 'medium' &&
                        'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                      t.priority === 'low' &&
                        'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                    )}
                  >
                    {t.priority}
                  </span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </motion.div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Attendance summary */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
          className="lg:col-span-2"
        >
          <GlassCard className="p-5 sm:p-6">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  Subject-wise attendance
                </p>
                <h2 className="mt-1 text-lg font-semibold tracking-tight">
                  Where you stand this semester
                </h2>
              </div>
              <Link href="/attendance" className="text-primary text-xs font-medium hover:underline">
                View detail
              </Link>
            </div>
            <ul className="mt-4 divide-y">
              {subjects.slice(0, 5).map((s) => {
                const p = pct(s.attended, s.total)
                const danger = p < 75
                return (
                  <li key={s.code} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <span
                          className={cn(
                            'text-xs font-semibold tabular-nums',
                            danger ? 'text-rose-500' : 'text-emerald-500',
                          )}
                        >
                          {p}%
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {s.code} · {s.attended}/{s.total} classes · {s.faculty}
                      </p>
                      <Progress
                        value={p}
                        className={cn('mt-2 h-1.5', danger && '[&>div]:bg-rose-500')}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>
          </GlassCard>
        </motion.div>

        {/* Upcoming */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.35 }}
        >
          <GlassCard className="p-5">
            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Upcoming
            </p>
            <h2 className="mt-1 text-lg font-semibold tracking-tight">Assignments & exams</h2>

            <div className="mt-4 space-y-2">
              {upcoming.map((a) => {
                const due = new Date(a.dueDate)
                return (
                  <div
                    key={a.id}
                    className="border-border/60 hover:border-primary/30 flex items-start gap-3 rounded-xl border p-3 transition-colors"
                  >
                    <span className="bg-primary/10 text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold">
                      {due.toLocaleDateString('en-US', { day: '2-digit' })}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-1 text-sm font-medium">{a.title}</p>
                      <p className="text-muted-foreground text-xs">
                        {a.subject} · due{' '}
                        {due.toLocaleDateString('en-US', { day: 'numeric', month: 'short' })}
                      </p>
                    </div>
                    <Badge variant="secondary" className="rounded-full text-[10px]">
                      {a.status}
                    </Badge>
                  </div>
                )
              })}
            </div>

            <Separator className="my-4" />

            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Exam schedule
            </p>
            <ul className="mt-2 space-y-2.5 text-sm">
              {exams.slice(0, 3).map((e) => (
                <li key={e.subject} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.subject}</p>
                    <p className="text-muted-foreground text-xs">
                      {e.hall} · {e.duration}
                    </p>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {new Date(e.date).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                    })}{' '}
                    · {e.time}
                  </span>
                </li>
              ))}
            </ul>
          </GlassCard>
        </motion.div>
      </div>

      {/* Announcements */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.4 }}
      >
        <GlassCard className="p-5 sm:p-6">
          <div className="flex items-end justify-between">
            <div>
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Recent announcements
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight">From your college</h2>
            </div>
            <Link
              href="/notifications"
              className="text-primary text-xs font-medium hover:underline"
            >
              See all
            </Link>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {announcements.slice(0, 4).map((a) => (
              <div
                key={a.id}
                className="border-border/60 hover:border-primary/30 hover:bg-primary/[0.02] group flex flex-col gap-2 rounded-xl border p-4 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <Badge
                    variant="secondary"
                    className={cn(
                      'rounded-full text-[10px] capitalize',
                      a.category === 'event' &&
                        'bg-violet-500/15 text-violet-600 dark:text-violet-400',
                      a.category === 'academic' &&
                        'bg-blue-500/15 text-blue-600 dark:text-blue-400',
                      a.category === 'placement' &&
                        'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                      a.category === 'admin' &&
                        'bg-amber-500/15 text-amber-600 dark:text-amber-400',
                    )}
                  >
                    {a.category}
                  </Badge>
                  {a.pinned ? <Pin className="text-primary h-3.5 w-3.5" /> : null}
                </div>
                <h3 className="text-sm leading-snug font-semibold">{a.title}</h3>
                <p className="text-muted-foreground line-clamp-2 text-xs">{a.body}</p>
                <p className="text-muted-foreground/70 mt-auto text-[11px]">
                  {new Date(a.postedAt).toLocaleDateString('en-US', {
                    day: 'numeric',
                    month: 'short',
                  })}
                </p>
              </div>
            ))}
          </div>
        </GlassCard>
      </motion.div>
    </div>
  )
}
