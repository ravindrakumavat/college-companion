'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { CalendarCheck, Plus, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FacultyLectureListItem } from '@/lib/faculty-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const STATE_BADGE: Record<string, string> = {
  'not-started':
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  marked:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  locked: 'bg-muted text-muted-foreground border-border',
}

const STATE_LABEL: Record<string, string> = {
  'not-started': 'Not started',
  marked: 'Marked',
  locked: 'Locked',
}

function formatDay(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export function FacultyAttendanceListView({
  lectures,
  canCreate,
  termName,
}: {
  lectures: FacultyLectureListItem[]
  canCreate: boolean
  termName: string
}) {
  // Group by date, newest day first within the window — the lectures
  // still needing marking are the ones that matter, and the date
  // headers keep a two-week list scannable.
  const byDate = new Map<string, FacultyLectureListItem[]>()
  for (const lecture of lectures) {
    const list = byDate.get(lecture.date) ?? []
    list.push(lecture)
    byDate.set(lecture.date, list)
  }
  const dates = [...byDate.keys()].sort().reverse()
  const router = useRouter()

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty"
        title="Attendance"
        description={`Scheduled lectures for ${termName} — the last 7 days through the end of this week, plus any marked sessions.`}
        actions={
          canCreate ? (
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => router.push('/faculty/attendance/new')}
            >
              <Plus className="h-3.5 w-3.5" /> New session
            </Button>
          ) : null
        }
      />

      {lectures.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No lectures scheduled in this window. When your college admin assigns you classes, they
            will show up here.
          </p>
        </GlassCard>
      ) : (
        dates.map((date) => (
          <div key={date} className="space-y-3">
            <h2 className="text-muted-foreground text-xs font-semibold tracking-widest uppercase">
              {formatDay(date)}
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {(byDate.get(date) ?? []).map((lecture, i) => (
                <motion.div
                  key={`${lecture.slotId ?? 'manual'}-${lecture.subjectId}-${lecture.startTime}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.32, delay: i * 0.04 }}
                >
                  <GlassCard interactive className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                          {lecture.startTime}
                          {lecture.endTime ? `–${lecture.endTime}` : ''} · Section{' '}
                          {lecture.sectionName}
                          {lecture.room ? ` · Room ${lecture.room}` : ''}
                          {lecture.type === 'MANUAL' ? ' · Manual session' : ''}
                        </p>
                        <h3 className="mt-1 truncate text-base font-semibold">
                          {lecture.subjectName}
                        </h3>
                        <p className="text-muted-foreground truncate text-sm">
                          {lecture.subjectCode}
                          {lecture.facultyName ? ` · ${lecture.facultyName}` : ''}
                        </p>
                      </div>
                      <Badge variant="outline" className={cn(STATE_BADGE[lecture.state])}>
                        {STATE_LABEL[lecture.state]}
                      </Badge>
                    </div>
                    <div className="mt-4 flex items-center justify-between gap-3">
                      {lecture.counts ? (
                        <p className="text-muted-foreground text-xs">
                          {lecture.counts.present} present · {lecture.counts.absent} absent
                          {lecture.counts.late > 0 ? ` · ${lecture.counts.late} late` : ''}
                          {lecture.counts.excused > 0 ? ` · ${lecture.counts.excused} excused` : ''}
                          {lecture.markedByName ? ` · by ${lecture.markedByName}` : ''}
                        </p>
                      ) : (
                        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                          <CalendarCheck className="h-3.5 w-3.5" /> Not marked yet
                        </p>
                      )}
                      {lecture.sessionId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => router.push(`/faculty/attendance/${lecture.sessionId}`)}
                        >
                          View
                        </Button>
                      ) : lecture.canMark && lecture.slotId ? (
                        <Button
                          size="sm"
                          onClick={() =>
                            router.push(
                              `/faculty/attendance/new?slotId=${lecture.slotId}&date=${lecture.date}`,
                            )
                          }
                        >
                          Mark
                        </Button>
                      ) : (
                        <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
                          <Users className="h-3.5 w-3.5" />
                          {lecture.facultyName || 'Another faculty'}
                        </span>
                      )}
                    </div>
                  </GlassCard>
                </motion.div>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}
