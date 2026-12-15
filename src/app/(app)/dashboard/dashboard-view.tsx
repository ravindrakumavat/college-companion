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
  X,
} from 'lucide-react'

import { cn, formatWallClockDate } from '@/lib/utils'
import type { DashboardData } from '@/lib/student-data'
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

// Quick actions are student actions only — marking attendance is a
// faculty action, so it is not offered here.
const quickActions = [
  {
    label: 'Submit assignment',
    icon: ClipboardCheck,
    href: '/assignments',
    tint: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  },
  {
    label: 'Upload notes',
    icon: FileText,
    href: '/notes',
    tint: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  },
  {
    label: 'Raise complaint',
    icon: MessageSquareWarning,
    href: '/complaints',
    tint: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  },
]

type ScratchTask = {
  id: string
  title: string
  due: string
  priority: 'low' | 'medium' | 'high'
  done: boolean
}

const categoryTint: Record<string, string> = {
  event: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  academic: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  placement: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  admin: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
}

export function DashboardView({ data }: { data: DashboardData }) {
  const router = useRouter()
  const companion = useCompanion()
  // Scratchpad only: there is no Task model, so tasks live in this
  // tab and start empty. Nothing here is presented as real data.
  const [tasks, setTasks] = useState<ScratchTask[]>([])
  const [newTitle, setNewTitle] = useState('')
  const [newPriority, setNewPriority] = useState<ScratchTask['priority']>('medium')

  const addTask = () => {
    const title = newTitle.trim()
    if (!title) return
    setTasks((arr) => [
      { id: `${Date.now()}`, title, due: 'Today', priority: newPriority, done: false },
      ...arr,
    ])
    setNewTitle('')
  }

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

  const removeTask = (id: string) => setTasks((arr) => arr.filter((t) => t.id !== id))

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`Welcome back, ${data.firstName}`}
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
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Overall attendance"
          value={`${data.overall.pct}%`}
          icon={<CalendarCheck className="h-5 w-5" />}
          hint={`${data.overall.attended} of ${data.overall.total} classes`}
          accent="blue"
          delay={0}
        />
        <StatCard
          label="Current GPA"
          value={data.gpa !== null ? data.gpa.toFixed(2) : '—'}
          icon={<GraduationCap className="h-5 w-5" />}
          hint={
            data.rank !== null
              ? `Rank #${data.rank} of ${data.rankTotal}`
              : 'No released grades yet'
          }
          accent="cyan"
          delay={0.05}
        />
        <StatCard
          label="Pending assignments"
          value={data.pendingCount}
          icon={<ClipboardList className="h-5 w-5" />}
          trend={
            data.overdueCount > 0
              ? { value: `${data.overdueCount} overdue`, positive: false }
              : undefined
          }
          hint={data.pendingCount === 0 ? 'All caught up' : 'Across all subjects'}
          accent="amber"
          delay={0.1}
        />
        <StatCard
          label="Days to next exam"
          value={data.nextExam ? data.nextExam.daysAway : '—'}
          icon={<Clock className="h-5 w-5" />}
          hint={
            data.nextExam
              ? `${data.nextExam.subject} · ${data.nextExam.time}`
              : 'No exams scheduled'
          }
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
                <h2 className="mt-1 text-lg font-semibold tracking-tight">Attendance over time</h2>
              </div>
            </div>
            <div className="mt-4">
              <PerformanceChart data={data.weeklyAttendance} />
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
                  className="group hover:border-foreground hover:bg-muted border-border relative flex flex-col gap-2 overflow-hidden rounded-xl border p-3 transition-[transform,opacity,background-color,border-color,color] duration-150"
                >
                  <span
                    className={cn('flex h-9 w-9 items-center justify-center rounded-xl', q.tint)}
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
            <div className="mt-2 flex gap-2">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addTask()
                }}
                placeholder="Add a quick task…"
                aria-label="Add a quick task"
                className="bg-muted focus:border-foreground h-8 min-w-0 flex-1 rounded-lg border border-transparent px-2.5 text-sm outline-none"
              />
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as ScratchTask['priority'])}
                aria-label="Task priority"
                className="bg-muted h-8 rounded-lg border border-transparent px-1.5 text-xs outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
              <Button size="sm" className="h-8" onClick={addTask}>
                Add
              </Button>
            </div>
            {tasks.length === 0 ? (
              <p className="text-muted-foreground mt-3 text-xs">
                No tasks yet — this list lives only in this tab.
              </p>
            ) : (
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
                      <p className={cn(t.done && 'text-muted-foreground line-through')}>
                        {t.title}
                      </p>
                      <p className="text-muted-foreground text-xs">{t.due}</p>
                    </div>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize',
                        t.priority === 'high' &&
                          'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                        t.priority === 'medium' &&
                          'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                        t.priority === 'low' &&
                          'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                      )}
                    >
                      {t.priority}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeTask(t.id)}
                      aria-label={`Remove "${t.title}"`}
                      className="text-muted-foreground hover:text-foreground mt-0.5"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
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
              {data.subjectAttendance.map((s) => {
                const danger = s.pct < data.threshold
                return (
                  <li key={s.code} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-3">
                        <p className="truncate text-sm font-medium">{s.name}</p>
                        <span
                          className={cn(
                            'text-xs font-semibold tabular-nums',
                            danger ? 'text-neutral-500' : 'text-neutral-500',
                          )}
                        >
                          {s.pct}%
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-xs">
                        {s.code} · {s.attended}/{s.total} classes
                        {s.faculty ? ` · ${s.faculty}` : ''}
                      </p>
                      <Progress
                        value={s.pct}
                        className={cn('mt-2 h-1.5', danger && '[&>div]:bg-foreground')}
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
              {data.upcomingAssignments.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Nothing due — you are all caught up.
                </p>
              ) : (
                data.upcomingAssignments.map((a) => {
                  return (
                    <div
                      key={a.id}
                      className="border-border hover:border-foreground flex items-start gap-3 rounded-xl border p-3 transition-colors"
                    >
                      <span className="bg-muted text-primary flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-semibold">
                        {formatWallClockDate(a.dueDate, { day: '2-digit' })}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-1 text-sm font-medium">{a.title}</p>
                        <p className="text-muted-foreground text-xs">
                          {a.subject} · due {formatWallClockDate(a.dueDate)}
                        </p>
                      </div>
                      <Badge
                        variant="secondary"
                        className={cn(
                          'rounded-full text-[10px]',
                          a.overdue &&
                            'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
                        )}
                      >
                        {a.overdue ? 'overdue' : 'pending'}
                      </Badge>
                    </div>
                  )
                })
              )}
            </div>

            <Separator className="my-4" />

            <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
              Exam schedule
            </p>
            {data.nextExam ? (
              <ul className="mt-2 space-y-2.5 text-sm">
                <li className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{data.nextExam.subject}</p>
                    <p className="text-muted-foreground text-xs">
                      {data.nextExam.room ?? 'Room to be announced'}
                    </p>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {new Date(data.nextExam.date).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                    })}{' '}
                    · {data.nextExam.time}
                  </span>
                </li>
              </ul>
            ) : (
              <p className="text-muted-foreground mt-2 text-sm">No exams scheduled.</p>
            )}
            <Link
              href="/timetable"
              className="text-primary mt-3 inline-block text-xs font-medium hover:underline"
            >
              Full timetable →
            </Link>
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
          {data.announcements.length === 0 ? (
            <p className="text-muted-foreground mt-4 text-sm">No announcements yet.</p>
          ) : (
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {data.announcements.map((a) => (
                <div
                  key={a.id}
                  className="border-border hover:border-foreground hover:bg-primary/[0.02] group flex flex-col gap-2 rounded-xl border p-4 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <Badge
                      variant="secondary"
                      className={cn(
                        'rounded-full text-[10px] capitalize',
                        categoryTint[a.category.toLowerCase()],
                      )}
                    >
                      {a.category.toLowerCase()}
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
          )}
        </GlassCard>
      </motion.div>
    </div>
  )
}
