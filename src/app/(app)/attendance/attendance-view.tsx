'use client'

import * as React from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck,
  ChevronRight,
  TrendingUp,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type { AttendanceData } from '@/lib/student-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'

const statusStyle: Record<string, string> = {
  present: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  absent: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  late: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
  excused: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
}

export function AttendanceView({ data }: { data: AttendanceData }) {
  const { threshold } = data

  const exportCsv = () => {
    // CSV-escape every field: a subject name with a comma, quote or
    // newline must not shift the columns.
    const escape = (v: string | number) => {
      const s = String(v)
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const header = 'Subject,Attended,Total,Percentage\n'
    const rows = data.subjects
      .map((s) => `${escape(s.name)},${s.attended},${s.total},${escape(`${s.pct}%`)}`)
      .join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'attendance.csv'
    a.click()
    URL.revokeObjectURL(url)
    toast.success('Attendance exported as attendance.csv')
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Attendance"
        title="Where you stand, subject by subject"
        description={`Below ${threshold}%? You will see it here first. Above 90%? Treat yourself to chai.`}
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Overall attendance"
          value={`${data.overall.pct}%`}
          icon={<CalendarCheck className="h-5 w-5" />}
          hint={`${data.overall.attended} of ${data.overall.total} classes`}
          accent="blue"
        />
        <StatCard
          label="Best subject"
          value={data.best ? `${data.best.pct}%` : '—'}
          icon={<TrendingUp className="h-5 w-5" />}
          hint={data.best ? data.best.name : 'No sessions yet'}
          accent="emerald"
          delay={0.05}
        />
        <StatCard
          label="At risk"
          value={data.atRiskCount}
          icon={<AlertTriangle className="h-5 w-5" />}
          hint={`Subjects under ${threshold}%`}
          accent="rose"
          delay={0.1}
        />
        <StatCard
          label="Streak"
          value={`${data.streakDays} days`}
          icon={<ArrowUpRight className="h-5 w-5" />}
          hint="Without a missed lecture"
          accent="cyan"
          delay={0.15}
        />
      </div>

      {data.atRisk.length ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <GlassCard className="border-border bg-muted p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  Attendance below {threshold}% in {data.atRisk.length} subject
                  {data.atRisk.length > 1 ? 's' : ''}
                </p>
                <p className="text-muted-foreground mt-1 text-sm">
                  Universities flag &lt;{threshold}% as exam-ineligible.
                  {data.lecturesToRecover > 0 ? (
                    <>
                      {' '}
                      Attend the next{' '}
                      <span className="text-foreground font-semibold">
                        {data.lecturesToRecover} consecutive lecture
                        {data.lecturesToRecover > 1 ? 's' : ''}
                      </span>{' '}
                      to recover.
                    </>
                  ) : null}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {data.atRisk.map((s) => (
                    <Badge
                      key={s.code}
                      variant="secondary"
                      className="border-foreground bg-muted text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                    >
                      {s.name} · {s.pct}%
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </GlassCard>
        </motion.div>
      ) : null}

      {/* Subject grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {data.subjects.map((s, i) => {
          const danger = s.pct < threshold
          const history = s.history
          const max = 100
          const w = 220
          const h = 56
          const points =
            history.length > 1
              ? history
                  .map((v, idx) => `${(idx * w) / (history.length - 1)},${h - (v / max) * h}`)
                  .join(' ')
              : ''
          const trendingUp = history.length > 1 && history[history.length - 1] >= history[0]
          return (
            <motion.div
              key={s.code}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: i * 0.04 }}
            >
              <GlassCard className="p-5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      {s.code}
                    </p>
                    <h3 className="mt-0.5 truncate text-base font-semibold">{s.name}</h3>
                    <p className="text-muted-foreground mt-0.5 text-xs">{s.faculty ?? '—'}</p>
                  </div>
                  <div className="text-right">
                    <p
                      className={cn(
                        'text-2xl font-semibold tabular-nums',
                        danger ? 'text-neutral-500' : 'text-neutral-500',
                      )}
                    >
                      {s.pct}%
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {s.attended}/{s.total}
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <Progress
                    value={s.pct}
                    className={cn('h-1.5', danger && '[&>div]:bg-foreground')}
                  />
                </div>

                <div className="mt-4 flex items-end justify-between">
                  {points ? (
                    <svg viewBox={`0 0 ${w} ${h}`} className="h-12 w-2/3">
                      <defs>
                        <linearGradient id={`g-${s.code}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="oklch(0.25 0 0)" stopOpacity="0.35" />
                          <stop offset="100%" stopColor="oklch(0.25 0 0)" stopOpacity="0" />
                        </linearGradient>
                      </defs>
                      <polyline
                        points={points}
                        fill="none"
                        className="stroke-neutral-500"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polygon points={`0,${h} ${points} ${w},${h}`} fill={`url(#g-${s.code})`} />
                    </svg>
                  ) : (
                    <p className="text-muted-foreground text-xs">No sessions yet this term.</p>
                  )}
                  <div className="text-muted-foreground flex items-center gap-1 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      {trendingUp ? (
                        <ArrowUpRight className="h-3 w-3 text-neutral-500" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3 text-neutral-500" />
                      )}
                      Trailing 12 fortnights
                    </span>
                    <ChevronRight className="h-3 w-3" />
                  </div>
                </div>
              </GlassCard>
            </motion.div>
          )
        })}
      </div>

      {/* History table */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.15 }}
      >
        <GlassCard className="overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <div>
              <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Attendance history
              </p>
              <h2 className="mt-0.5 text-base font-semibold">Last 7 sessions</h2>
            </div>
            <Button variant="ghost" size="sm" className="text-xs" onClick={exportCsv}>
              Export CSV
            </Button>
          </div>
          {data.history.length === 0 ? (
            <p className="text-muted-foreground px-5 pb-5 text-sm">
              No attendance records yet this term.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted text-muted-foreground text-xs">
                  <tr>
                    <th className="px-5 py-3 text-left font-medium">Date</th>
                    <th className="px-5 py-3 text-left font-medium">Subject</th>
                    <th className="px-5 py-3 text-left font-medium">Faculty</th>
                    <th className="px-5 py-3 text-left font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.history.map((r, idx) => (
                    <tr key={idx} className="hover:bg-muted">
                      <td className="text-muted-foreground px-5 py-2.5 text-xs">
                        {new Date(r.date).toLocaleDateString('en-US', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </td>
                      <td className="px-5 py-2.5 text-sm font-medium">{r.subject}</td>
                      <td className="text-muted-foreground px-5 py-2.5 text-xs">
                        {r.faculty || '—'}
                      </td>
                      <td className="px-5 py-2.5">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                            statusStyle[r.status] ?? statusStyle.present,
                          )}
                        >
                          {r.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </GlassCard>
      </motion.div>
    </div>
  )
}
