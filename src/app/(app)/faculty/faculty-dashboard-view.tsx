'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { CalendarCheck, ClipboardCheck, ClipboardList, TriangleAlert, Users } from 'lucide-react'

import { cn } from '@/lib/utils'
import type { FacultyDashboardData } from '@/lib/faculty-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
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

export function FacultyDashboardView({
  data,
  isHod,
  canMark,
}: {
  data: FacultyDashboardData
  isHod: boolean
  /** False for HoD-only users (and faculty with no assignments): they
   * cannot mark anything, so "All caught up" would be misleading. */
  canMark: boolean
}) {
  const router = useRouter()
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty"
        title={`Today's lectures`}
        description={`${formatDay(data.date)} · ${data.termName}${isHod ? ' · Head of Department' : ''}`}
        actions={
          <Button size="sm" onClick={() => router.push('/faculty/attendance')}>
            All lectures
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Lectures today"
          value={data.todayTotal}
          icon={<CalendarCheck className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="To mark"
          value={data.todayToMark}
          icon={<ClipboardList className="h-5 w-5" />}
          accent="amber"
          delay={0.05}
          hint={
            data.todayToMark === 0
              ? canMark
                ? 'All caught up'
                : 'Nothing to mark'
              : 'Waiting for you'
          }
        />
        <StatCard
          label="Pending grading"
          value={data.pendingGrading}
          icon={<ClipboardCheck className="h-5 w-5" />}
          accent="cyan"
          delay={0.1}
        />
        <StatCard
          label="At-risk students"
          value={data.atRiskCount}
          icon={<TriangleAlert className="h-5 w-5" />}
          accent="rose"
          delay={0.15}
          hint={`Across ${data.classCount} classes · ${data.studentCount} students`}
        />
      </div>

      {data.classCount === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No classes assigned yet — ask your college admin to assign you a subject and section.
          </p>
        </GlassCard>
      ) : data.today.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No lectures scheduled for today. The full list is under Attendance.
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.today.map((lecture, i) => (
            <motion.div
              key={lecture.slotId ?? `${lecture.subjectId}-${lecture.startTime}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: i * 0.04 }}
            >
              <GlassCard interactive className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      {lecture.startTime}–{lecture.endTime} · Section {lecture.sectionName}
                      {lecture.room ? ` · Room ${lecture.room}` : ''}
                    </p>
                    <h3 className="mt-1 truncate text-base font-semibold">{lecture.subjectName}</h3>
                    <p className="text-muted-foreground truncate text-sm">
                      {lecture.subjectCode}
                      {lecture.facultyName ? ` · ${lecture.facultyName}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {!lecture.published ? (
                      <Badge
                        variant="outline"
                        className="border-neutral-300 bg-neutral-100 text-neutral-700 dark:border-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        Unpublished
                      </Badge>
                    ) : null}
                    <Badge variant="outline" className={cn(STATE_BADGE[lecture.state])}>
                      {STATE_LABEL[lecture.state]}
                    </Badge>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  {lecture.counts ? (
                    <p className="text-muted-foreground text-xs">
                      {lecture.counts.present} present · {lecture.counts.absent} absent
                      {lecture.counts.late > 0 ? ` · ${lecture.counts.late} late` : ''}
                      {lecture.counts.excused > 0 ? ` · ${lecture.counts.excused} excused` : ''}
                    </p>
                  ) : (
                    <p className="text-muted-foreground text-xs">Not marked yet</p>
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
      )}
    </div>
  )
}
