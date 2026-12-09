'use client'

import * as React from 'react'
import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import {
  CalendarRange,
  Coffee,
  FlaskConical,
  GraduationCap,
  MapPin,
  PenLine,
  Users,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import { weeklySchedule, type WeeklySlot } from '@/lib/mock-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'

const days: WeeklySlot['day'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const dayLabels: Record<WeeklySlot['day'], string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
}

const typeStyle: Record<WeeklySlot['type'], string> = {
  lecture: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
  lab: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  tutorial: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  break: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
}

const typeIcon: Record<WeeklySlot['type'], React.ElementType> = {
  lecture: GraduationCap,
  lab: FlaskConical,
  tutorial: Users,
  break: Coffee,
}

function timeToMin(t: string) {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

const dayStart = 9 * 60
const dayEnd = 16 * 60

export default function TimetablePage() {
  const today = (
    new Date('2026-05-17').toLocaleDateString('en-US', { weekday: 'short' }) as string
  ).slice(0, 3) as WeeklySlot['day']

  const grouped = useMemo(() => {
    const map: Record<WeeklySlot['day'], WeeklySlot[]> = {
      Mon: [],
      Tue: [],
      Wed: [],
      Thu: [],
      Fri: [],
      Sat: [],
    }
    for (const s of weeklySchedule) map[s.day].push(s)
    for (const d of days) map[d].sort((a, b) => timeToMin(a.start) - timeToMin(b.start))
    return map
  }, [])

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Timetable"
        title="Your week, at a glance"
        description="Lectures, labs, tutorials and breaks — colour-coded so your schedule is readable from across the room."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() =>
                toast.info(
                  'Timetable edits flow through the academic office — feature coming soon.',
                )
              }
            >
              <PenLine className="h-3.5 w-3.5" /> Edit
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => {
                const ics =
                  'BEGIN:VCALENDAR\nVERSION:2.0\nPRODID:-//Companion//Timetable//EN\nEND:VCALENDAR'
                const blob = new Blob([ics], { type: 'text/calendar' })
                const url = URL.createObjectURL(blob)
                const a = document.createElement('a')
                a.href = url
                a.download = 'timetable.ics'
                a.click()
                URL.revokeObjectURL(url)
                toast.success(
                  'Synced — timetable.ics downloaded. Import it into your calendar app.',
                )
              }}
            >
              <CalendarRange className="h-3.5 w-3.5" /> Sync to calendar
            </Button>
          </>
        }
      />

      {/* Mobile day list */}
      <div className="space-y-4 lg:hidden">
        {days.map((d) => (
          <GlassCard key={d} className="overflow-hidden">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <p className="text-sm font-semibold">{dayLabels[d]}</p>
              {d === today ? (
                <span className="bg-primary/10 text-primary rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase">
                  Today
                </span>
              ) : null}
            </div>
            <ul className="divide-y">
              {grouped[d].map((s) => {
                const Icon = typeIcon[s.type]
                return (
                  <li key={`${d}-${s.start}`} className="flex items-start gap-3 px-4 py-3">
                    <div className="text-muted-foreground w-16 shrink-0 font-mono text-xs leading-tight">
                      <p>{s.start}</p>
                      <p>{s.end}</p>
                    </div>
                    <div className={cn('flex-1 rounded-xl border p-3 text-sm', typeStyle[s.type])}>
                      <div className="flex items-center gap-1.5 text-xs font-semibold opacity-80">
                        <Icon className="h-3.5 w-3.5" /> {s.type}
                      </div>
                      <p className="mt-1 font-semibold">{s.subject}</p>
                      <p className="mt-0.5 text-xs opacity-80">{s.faculty}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] opacity-80">
                        <MapPin className="h-3 w-3" /> {s.room}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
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
                  d === today ? 'text-primary bg-primary/5' : '',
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
              {Array.from({ length: 8 }).map((_, i) => {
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
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-card/30 h-16 border-b" />
                ))}
                {grouped[d].map((s) => {
                  const startMin = timeToMin(s.start)
                  const endMin = timeToMin(s.end)
                  const top = ((startMin - dayStart) / 60) * 64
                  const height = ((endMin - startMin) / 60) * 64
                  if (endMin <= dayStart || startMin >= dayEnd) return null
                  const Icon = typeIcon[s.type]
                  return (
                    <motion.div
                      key={`${d}-${s.start}`}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ duration: 0.3, delay: 0.1 }}
                      className={cn(
                        'absolute right-1 left-1 overflow-hidden rounded-lg border p-2 text-[11px] leading-tight shadow-sm transition-all hover:z-10 hover:shadow-md',
                        typeStyle[s.type],
                      )}
                      style={{ top: top + 2, height: Math.max(height - 4, 24) }}
                    >
                      <div className="flex items-center gap-1 text-[10px] font-semibold opacity-80">
                        <Icon className="h-3 w-3" /> {s.start}
                      </div>
                      <p className="mt-0.5 line-clamp-2 font-semibold">{s.subject}</p>
                      <p className="mt-0.5 line-clamp-1 text-[10px] opacity-80">{s.faculty}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] opacity-80">
                        <MapPin className="h-2.5 w-2.5" /> {s.room}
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
        {(Object.keys(typeStyle) as WeeklySlot['type'][]).map((k) => (
          <span key={k} className="text-muted-foreground inline-flex items-center gap-2">
            <span className={cn('h-3 w-3 rounded border', typeStyle[k])} />
            <span className="capitalize">{k}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
