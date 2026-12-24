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
        description="Track attendance across all subjects to maintain exam eligibility."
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
          <GlassCard className="border-amber-300 bg-amber-50 p-5 dark:border-amber-800 dark:bg-amber-950">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  Attendance below {threshold}% in {data.atRisk.length} subject
                  {data.atRisk.length > 1 ? 's' : ''}
                </p>
                <p className="mt-1 text-sm text-amber-900 dark:text-amber-100">
                  Attendance below {threshold}% disqualifies you from exams.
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
                    <a
                      key={s.code}
                      href={`#subject-${s.code}`}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 transition-colors hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:outline-none dark:border-amber-800 dark:bg-amber-900 dark:text-amber-100 dark:hover:bg-amber-800"
                    >
                      {s.name} · {s.pct}%
                      <ChevronRight className="h-3 w-3" aria-hidden="true" />
                    </a>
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
              <GlassCard className="p-5" id={`subject-${s.code}`}>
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
                        danger ? 'text-foreground' : 'text-neutral-600 dark:text-neutral-400',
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
                    aria-label={`${s.name} attendance`}
                    className={cn('h-1.5', danger && '[&>div]:bg-foreground')}
                  />
                </div>

                <div className="mt-4 flex items-end justify-between">
                  {points ? (
                    <svg
                      viewBox={`0 0 ${w} ${h + 16}`}
                      className="h-16 w-2/3"
                      role="img"
                      aria-label={`${s.name} attendance trend over the last 24 weeks, currently ${s.pct}%`}
                    >
                      {[100, threshold, 50].map((ref) => (
                        <g key={ref}>
                          <line
                            x1="0"
                            x2={w}
                            y1={h - (ref / max) * h}
                            y2={h - (ref / max) * h}
                            className={
                              ref === threshold
                                ? 'stroke-neutral-400 dark:stroke-neutral-500'
                                : 'stroke-neutral-200 dark:stroke-neutral-800'
                            }
                            strokeWidth="1"
                            strokeDasharray={ref === threshold ? '4 3' : undefined}
                          />
                          <text
                            x={w}
                            y={h - (ref / max) * h - 2}
                            textAnchor="end"
                            className="fill-neutral-500 text-[8px] dark:fill-neutral-400"
                          >
                            {ref}%
                          </text>
                        </g>
                      ))}
                      <polygon
                        points={`0,${h} ${points} ${w},${h}`}
                        className="fill-neutral-200/60 dark:fill-neutral-800/60"
                      />
                      <polyline
                        points={points}
                        fill="none"
                        className="stroke-neutral-800 dark:stroke-neutral-200"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {history.map((v, idx) => (
                        <circle
                          key={idx}
                          cx={(idx * w) / (history.length - 1)}
                          cy={h - (v / max) * h}
                          r="6"
                          fill="transparent"
                          tabIndex={0}
                          className="focus:outline-none"
                        >
                          <title>
                            Weeks {idx * 2 + 1}–{idx * 2 + 2}: {v}%
                          </title>
                        </circle>
                      ))}
                      <text
                        x="0"
                        y={h + 12}
                        className="fill-neutral-500 text-[8px] dark:fill-neutral-400"
                      >
                        Week 2
                      </text>
                      <text
                        x={w}
                        y={h + 12}
                        textAnchor="end"
                        className="fill-neutral-500 text-[8px] dark:fill-neutral-400"
                      >
                        Week 24
                      </text>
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
                      Last 24 weeks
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
