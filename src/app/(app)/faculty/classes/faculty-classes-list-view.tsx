'use client'

import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { CalendarCheck, ClipboardList, Users } from 'lucide-react'

import type { FacultyClassListItem } from '@/lib/faculty-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

export function FacultyClassesListView({
  classes,
  termName,
  isHod,
}: {
  classes: FacultyClassListItem[]
  termName: string
  /** The list includes the caller's department classes, not just
   * their own — the header says so instead of "Your classes". */
  isHod: boolean
}) {
  const router = useRouter()

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty"
        title="Classes"
        description={`${isHod ? 'Department classes' : 'Your classes'} for ${termName} — enrolment, average attendance and ungraded work at a glance.`}
      />

      {classes.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            {isHod
              ? 'No classes in your department yet.'
              : 'No classes assigned yet — ask your college admin to assign you a subject and section.'}
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {classes.map((c, i) => (
            <motion.div
              key={`${c.subjectId}:${c.sectionId}`}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, delay: i * 0.04 }}
            >
              <GlassCard interactive className="flex h-full flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                      {c.subjectCode} · Section {c.sectionName}
                    </p>
                    <h3 className="mt-1 truncate text-base font-semibold">{c.subjectName}</h3>
                    <p className="text-muted-foreground truncate text-sm">by {c.facultyName}</p>
                  </div>
                  {!c.canWrite ? (
                    <Badge
                      variant="outline"
                      className="border-border bg-muted text-muted-foreground shrink-0"
                    >
                      View only
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5" />
                      {c.studentCount} student{c.studentCount === 1 ? '' : 's'}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <CalendarCheck className="h-3.5 w-3.5" />
                      {c.avgAttendance === null ? '—' : `${c.avgAttendance}%`} attendance
                    </span>
                    <span className="flex items-center gap-1.5">
                      <ClipboardList className="h-3.5 w-3.5" />
                      {c.ungradedCount} ungraded
                    </span>
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => router.push(`/faculty/classes/${c.subjectId}/${c.sectionId}`)}
                  >
                    Open class
                  </Button>
                </div>
              </GlassCard>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}
