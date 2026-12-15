'use client'

import * as React from 'react'
import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { CalendarRange, Coffee, FlaskConical, GraduationCap, MapPin, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { TimetableData, TimetableSlotView } from '@/lib/student-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { buttonVariants } from '@/components/ui/button'

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
type DayKey = (typeof days)[number]
const dayLabels: Record<DayKey, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
}

type SlotType = 'lecture' | 'lab' | 'tutorial' | 'break'
const typeStyle: Record<SlotType, string> = {
  lecture: 'border-neutral-500 bg-neutral-500 text-neutral-700 dark:text-neutral-300',
  lab: 'border-neutral-500 bg-neutral-500 text-neutral-700 dark:text-neutral-300',
  tutorial: 'border-neutral-500 bg-neutral-500 text-neutral-700 dark:text-neutral-300',
  break: 'border-neutral-500 bg-neutral-500 text-neutral-700 dark:text-neutral-300',
}

const typeIcon: Record<SlotType, React.ElementType> = {
  lecture: GraduationCap,
  lab: FlaskConical,
  tutorial: Users,
  break: Coffee,
}

function slotType(s: TimetableSlotView): SlotType {
  switch (s.type) {
    case 'LAB':
      return 'lab'
    case 'TUTORIAL':
      return 'tutorial'
    case 'BREAK':
      return 'break'
    default:
      return 'lecture'
  }
}

function timeToMin(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function TimetableView({ data }: { data: TimetableData }) {
  // Real "today" (Mon–Sat columns only; Sunday has no classes).
  const jsDay = new Date().getDay()
  const today = jsDay === 0 ? null : days[(jsDay + 6) % 7]

  const grouped = useMemo(() => {
    const map: Record<DayKey, TimetableSlotView[]> = {
      Mon: [],
      Tue: [],
      Wed: [],
      Thu: [],
      Fri: [],
      Sat: [],
    }
    for (const s of data.slots) {
      // Sunday slots (dayOfWeek 6) have no column in the Mon–Sat grid
      // and are omitted — a Sunday slot must never crash the page.
      const key = days[s.dayOfWeek]
      if (!key) continue
      map[key].push(s)
    }
    for (const d of days) map[d].sort((a, b) => timeToMin(a.startTime) - timeToMin(b.startTime))
    return map
  }, [data.slots])

  // Grid bounds follow the real slots, falling back to 09:00–16:00.
  const dayStart = useMemo(() => {
    const mins = data.slots.map((s) => timeToMin(s.startTime))
    return mins.length ? Math.floor(Math.min(...mins) / 60) * 60 : 9 * 60
  }, [data.slots])
  const dayEnd = useMemo(() => {
    const mins = data.slots.map((s) => timeToMin(s.endTime))
    return mins.length ? Math.ceil(Math.max(...mins) / 60) * 60 : 16 * 60
  }, [data.slots])
  const hours = Math.max(1, (dayEnd - dayStart) / 60)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Timetable"
        title="Your week, at a glance"
        description="Lectures, labs, tutorials and breaks — colour-coded so your schedule is readable from across the room."
        actions={
          <a href="/api/timetable/ics" className={cn(buttonVariants({ size: 'sm' }), 'gap-1.5')}>
            <CalendarRange className="h-3.5 w-3.5" /> Sync to calendar
          </a>
        }
      />

      {/* Mobile day list */}
      <div className="space-y-4 lg:hidden">
        {days.map((d) => (
          <GlassCard key={d} className="overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <p className="text-sm font-semibold">{dayLabels[d]}</p>
              {d === today ? (
                <span className="bg-muted text-primary rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase">
                  Today
                </span>
              ) : null}
            </div>
            {grouped[d].length === 0 ? (
              <p className="text-muted-foreground px-4 py-3 text-sm">No classes.</p>
            ) : (
              <ul className="divide-y">
                {grouped[d].map((s) => {
                  const type = slotType(s)
                  const Icon = typeIcon[type]
                  return (
                    <li key={s.id} className="flex items-start gap-3 px-4 py-3">
                      <div className="text-muted-foreground w-16 shrink-0 font-mono text-xs leading-tight">
                        <p>{s.startTime}</p>
                        <p>{s.endTime}</p>
                      </div>
                      <div className={cn('flex-1 rounded-xl border p-3 text-sm', typeStyle[type])}>
                        <div className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                          <Icon className="h-3.5 w-3.5" /> {type}
                          {s.isExam ? <span className="ml-1">· Exam</span> : null}
                        </div>
                        <p className="mt-1 font-semibold">{s.subject ?? s.title ?? '—'}</p>
                        <p className="mt-0.5 text-xs opacity-80">{s.faculty ?? ''}</p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] opacity-80">
                          <MapPin className="h-3 w-3" /> {s.room ?? '—'}
                        </p>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </GlassCard>
        ))}
      </div>

      {/* Desktop grid timetable */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="hidden lg:block"
      >
        <GlassCard className="overflow-hidden">
          <div className="grid grid-cols-[64px_repeat(6,minmax(0,1fr))] border-b text-xs">
            <div className="text-muted-foreground border-r p-3 font-medium">Time</div>
            {days.map((d) => (
              <div
                key={d}
                className={cn(
                  'border-r p-3 text-center font-semibold last:border-r-0',
                  d === today ? 'text-primary bg-muted' : '',
                )}
              >
                <p>{dayLabels[d]}</p>
                {d === today ? (
                  <p className="text-[10px] tracking-widest uppercase">Today</p>
                ) : null}
              </div>
            ))}
          </div>
          <div className="relative grid grid-cols-[64px_repeat(6,minmax(0,1fr))]">
            {/* Time column */}
            <div className="border-r">
              {Array.from({ length: hours }).map((_, i) => {
                const min = dayStart + i * 60
                const h = Math.floor(min / 60)
                const label = `${h.toString().padStart(2, '0')}:00`
                return (
                  <div
                    key={i}
                    className="text-muted-foreground h-16 border-b px-2 pt-1 text-[10px]"
                  >
                    {label}
                  </div>
                )
              })}
            </div>

            {/* Day columns */}
            {days.map((d) => (
              <div key={d} className="relative border-r last:border-r-0">
                {Array.from({ length: hours }).map((_, i) => (
                  <div key={i} className="bg-card h-16 border-b" />
                ))}
                {grouped[d].map((s) => {
                  const startMin = timeToMin(s.startTime)
                  const endMin = timeToMin(s.endTime)
                  const top = ((startMin - dayStart) / 60) * 64
                  const height = ((endMin - startMin) / 60) * 64
                  if (endMin <= dayStart || startMin >= dayEnd) return null
                  const type = slotType(s)
                  const Icon = typeIcon[type]
                  return (
                    <motion.div
                      key={s.id}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.3, delay: 0.1 }}
                      className={cn(
                        'absolute right-1 left-1 overflow-hidden rounded-xl border p-2.5 text-[11px] leading-tight transition-[transform,opacity,background-color,border-color,color] duration-150 hover:z-10 hover:border-neutral-400 dark:hover:border-neutral-500',
                        typeStyle[type],
                      )}
                      style={{ top: top + 2, height: Math.max(height - 4, 24) }}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-semibold opacity-80">
                        <Icon className="h-3 w-3" /> {s.startTime}
                      </div>
                      <p className="mt-0.5 line-clamp-2 font-semibold">
                        {s.subject ?? s.title ?? '—'}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[10px] opacity-80">
                        {s.faculty ?? ''}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] opacity-80">
                        <MapPin className="h-2.5 w-2.5" /> {s.room ?? '—'}
                      </p>
                    </motion.div>
                  )
                })}
              </div>
            ))}
          </div>
        </GlassCard>
      </motion.div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {(Object.keys(typeStyle) as SlotType[]).map((k) => (
          <span key={k} className="text-muted-foreground inline-flex items-center gap-2">
            <span className={cn('h-3 w-3 rounded border', typeStyle[k])} />
            <span className="capitalize">{k}</span>
          </span>
        ))}
      </div>

      {/* Exam schedule + holidays */}
      <div className="grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Exam schedule
          </p>
          <h2 className="mt-1 text-base font-semibold">This term</h2>
          {data.exams.length === 0 ? (
            <p className="text-muted-foreground mt-3 text-sm">
              No exams scheduled yet — they will appear here when the academic office posts them.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5 text-sm">
              {data.exams.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{e.subject ?? e.title ?? 'Exam'}</p>
                    <p className="text-muted-foreground text-xs">
                      {dayLabels[days[e.dayOfWeek]] ?? 'Sunday'} ·{' '}
                      {e.room ?? 'Room to be announced'}
                    </p>
                  </div>
                  <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
                    {e.startTime} – {e.endTime}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
        <GlassCard className="p-5">
          <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
            Holidays
          </p>
          <h2 className="mt-1 text-base font-semibold">No classes on these days</h2>
          {data.holidays.length === 0 ? (
            <p className="text-muted-foreground mt-3 text-sm">
              No holidays configured for this college yet.
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5 text-sm">
              {data.holidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-3">
                  <p className="font-medium">{h.name}</p>
                  <span className="text-muted-foreground text-xs tabular-nums">
                    {new Date(`${h.date}T00:00:00`).toLocaleDateString('en-US', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </GlassCard>
      </div>
    </div>
  )
}
