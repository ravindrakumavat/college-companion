'use client'

import * as React from 'react'
import { useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CalendarCheck,
  ChevronRight,
  Filter,
  TrendingUp,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { subjects } from '@/lib/mock-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'

function pct(a: number, t: number) {
  return Math.round((a / t) * 100)
}

const overall = (() => {
  const a = subjects.reduce((s, x) => s + x.attended, 0)
  const t = subjects.reduce((s, x) => s + x.total, 0)
  return { value: pct(a, t), attended: a, total: t }
})()

const lowRisk = subjects.filter((s) => pct(s.attended, s.total) < 75)

// 12 fortnight history per subject (synthetic but consistent)
function buildHistory(seed: number) {
  const out: number[] = []
  let v = 70 + ((seed * 7) % 18)
  for (let i = 0; i < 12; i++) {
    v += ((seed * (i + 1)) % 11) - 5
    v = Math.max(50, Math.min(100, v))
    out.push(v)
  }
  return out
}

export default function AttendancePage() {
  const [marked, setMarked] = useState(false)

  const markToday = () => {
    if (marked) {
      toast.info('Today’s attendance is already marked.')
      return
    }
    setMarked(true)
    toast.success('Attendance marked for today across 4 lectures.')
  }

  const exportCsv = () => {
    const header = 'Subject,Attended,Total,Percentage\n'
    const rows = subjects
      .map((s) => `${s.name},${s.attended},${s.total},${pct(s.attended, s.total)}%`)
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
        description="Below 75%? You will see it here first. Above 90%? Treat yourself to chai."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => toast.info('Filters coming soon — for now use the cards below.')}
            >
              <Filter className="h-3.5 w-3.5" /> Filter
            </Button>
            <Button size="sm" className="gap-1.5" onClick={markToday}>
              <CalendarCheck className="h-3.5 w-3.5" /> {marked ? 'Marked' : 'Mark today'}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Overall attendance"
          value={`${overall.value}%`}
          icon={CalendarCheck}
          trend={{ value: '+3.2%', positive: true }}
          hint={`${overall.attended} of ${overall.total} classes`}
          accent="blue"
        />
        <StatCard
          label="Best subject"
          value={`${pct(subjects[5].attended, subjects[5].total)}%`}
          icon={TrendingUp}
          hint={subjects[5].name}
          accent="emerald"
          delay={0.05}
        />
        <StatCard
          label="At risk"
          value={lowRisk.length}
          icon={AlertTriangle}
          hint="Subjects under 75%"
          accent="rose"
          delay={0.1}
          trend={{ value: '+1 since last fortnight', positive: false }}
        />
        <StatCard
          label="Streak"
          value="11 days"
          icon={ArrowUpRight}
          hint="Without a missed lecture"
          accent="cyan"
          delay={0.15}
        />
      </div>

      {lowRisk.length ? (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          <GlassCard className="border-rose-400/30 bg-rose-500/[0.04] p-5">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">
                  Attendance below 75% in {lowRisk.length} subject{lowRisk.length > 1 ? 's' : ''}
                </p>
                <p className="text-muted-foreground mt-1 text-sm">
                  Universities flag &lt;75% as exam-ineligible. Attend the next{' '}
                  <span className="text-foreground font-semibold">4 consecutive lectures</span> to
                  recover.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {lowRisk.map((s) => (
                    <Badge
                      key={s.code}
                      variant="secondary"
                      className="border-rose-400/30 bg-rose-500/10 text-rose-600 dark:text-rose-400"
                    >
                      {s.name} · {pct(s.attended, s.total)}%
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
        {subjects.map((s, i) => {
          const p = pct(s.attended, s.total)
          const danger = p < 75
          const history = buildHistory(s.code.charCodeAt(s.code.length - 1))
          const max = 100
          const w = 220
          const h = 56
          const points = history
            .map((v, idx) => `${(idx * w) / (history.length - 1)},${h - (v / max) * h}`)
            .join(' ')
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
                    <p className="text-muted-foreground mt-0.5 text-xs">{s.faculty}</p>
                  </div>
                  <div className="text-right">
                    <p
                      className={cn(
                        'text-2xl font-semibold tabular-nums',
                        danger ? 'text-rose-500' : 'text-emerald-500',
                      )}
                    >
                      {p}%
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {s.attended}/{s.total}
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <Progress value={p} className={cn('h-1.5', danger && '[&>div]:bg-rose-500')} />
                </div>

                <div className="mt-4 flex items-end justify-between">
                  <svg viewBox={`0 0 ${w} ${h}`} className="h-12 w-2/3">
                    <defs>
                      <linearGradient id={`g-${s.code}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="oklch(0.55 0.21 263)" stopOpacity="0.35" />
                        <stop offset="100%" stopColor="oklch(0.55 0.21 263)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <polyline
                      points={points}
                      fill="none"
                      className="stroke-blue-500"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <polygon points={`0,${h} ${points} ${w},${h}`} fill={`url(#g-${s.code})`} />
                  </svg>
                  <div className="text-muted-foreground flex items-center gap-1 text-[11px]">
                    <span className="inline-flex items-center gap-1">
                      {history[history.length - 1] >= history[0] ? (
                        <ArrowUpRight className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <ArrowDownRight className="h-3 w-3 text-rose-500" />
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
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-muted-foreground text-xs">
                <tr>
                  <th className="px-5 py-3 text-left font-medium">Date</th>
                  <th className="px-5 py-3 text-left font-medium">Subject</th>
                  <th className="px-5 py-3 text-left font-medium">Faculty</th>
                  <th className="px-5 py-3 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {[
                  {
                    d: '17 May',
                    subj: 'System Programming',
                    f: 'Dr. Anjali Rao',
                    status: 'present',
                  },
                  {
                    d: '17 May',
                    subj: 'Cryptography & Sec.',
                    f: 'Prof. Vikram Joshi',
                    status: 'present',
                  },
                  { d: '16 May', subj: 'Mobile Computing', f: 'Dr. Neha Sharma', status: 'absent' },
                  {
                    d: '16 May',
                    subj: 'AI & Soft Computing',
                    f: 'Prof. Rahul Iyer',
                    status: 'present',
                  },
                  { d: '15 May', subj: 'Cloud Computing', f: 'Dr. Sara Khan', status: 'absent' },
                  {
                    d: '15 May',
                    subj: 'System Programming',
                    f: 'Dr. Anjali Rao',
                    status: 'present',
                  },
                  {
                    d: '15 May',
                    subj: 'Sys. Programming Lab',
                    f: 'Prof. Anjali Rao',
                    status: 'present',
                  },
                ].map((r, idx) => (
                  <tr key={idx} className="hover:bg-muted/40">
                    <td className="text-muted-foreground px-5 py-2.5 text-xs">{r.d}</td>
                    <td className="px-5 py-2.5 text-sm font-medium">{r.subj}</td>
                    <td className="text-muted-foreground px-5 py-2.5 text-xs">{r.f}</td>
                    <td className="px-5 py-2.5">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                          r.status === 'present'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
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
        </GlassCard>
      </motion.div>
    </div>
  )
}
