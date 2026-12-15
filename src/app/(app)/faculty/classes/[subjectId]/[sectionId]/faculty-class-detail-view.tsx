'use client'

import { useRouter } from 'next/navigation'
import { CalendarCheck, ClipboardList, TriangleAlert, Users } from 'lucide-react'

import { cn, formatWallClockDate } from '@/lib/utils'
import type { ClassStudentSubmission, FacultyClassDetail } from '@/lib/faculty-data'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { StatCard } from '@/components/shared/stat-card'
import { Pagination } from '@/components/shared/pagination'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

const statusStyle: Record<ClassStudentSubmission['status'], string> = {
  'not-submitted': 'bg-muted text-muted-foreground border-border',
  submitted:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  late: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  missing:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  graded:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

const statusLabel: Record<ClassStudentSubmission['status'], string> = {
  'not-submitted': 'Not submitted',
  submitted: 'Submitted',
  late: 'Late',
  missing: 'Missing',
  graded: 'Graded',
}

/** Grade value as the faculty member sees it — unreleased grades are
 * shown here (students never see them until release). */
function gradeText(sub: ClassStudentSubmission): string {
  const value =
    sub.marks !== null
      ? `${sub.marks}${sub.totalMarks !== null ? `/${sub.totalMarks}` : ''}`
      : (sub.gradeLetter ?? '')
  if (!value) return sub.released ? 'Released' : 'Not released'
  return `${value} · ${sub.released ? 'Released' : 'Not released'}`
}

export function FacultyClassDetailView({ data }: { data: FacultyClassDetail }) {
  const router = useRouter()

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Faculty · Classes"
        title={`${data.subjectName} — Section ${data.sectionName}`}
        description={`${data.subjectCode} · ${data.termName} · by ${data.facultyName} · At-risk is below ${data.threshold}% attendance.`}
        actions={
          data.canWrite ? (
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() =>
                router.push(
                  `/faculty/attendance/new?subjectId=${data.subjectId}&sectionId=${data.sectionId}`,
                )
              }
            >
              <CalendarCheck className="h-3.5 w-3.5" /> Mark attendance
            </Button>
          ) : null
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Students"
          value={data.studentCount}
          icon={<Users className="h-5 w-5" />}
          accent="blue"
        />
        <StatCard
          label="Average attendance"
          value={data.avgAttendance === null ? '—' : `${data.avgAttendance}%`}
          icon={<CalendarCheck className="h-5 w-5" />}
          accent="cyan"
          hint={data.avgAttendance === null ? 'No sessions marked yet' : undefined}
        />
        <StatCard
          label="At-risk students"
          value={data.atRiskCount}
          icon={<TriangleAlert className="h-5 w-5" />}
          accent="rose"
          hint={`Below ${data.threshold}% attendance`}
        />
        <StatCard
          label="Assignments"
          value={data.assignments.length}
          icon={<ClipboardList className="h-5 w-5" />}
          accent="ink"
          hint="Published and closed"
        />
      </div>

      {!data.canWrite ? (
        <GlassCard className="p-4">
          <p className="text-sm leading-relaxed">
            You can view this class because it belongs to your department, but only the assigned
            faculty member can mark attendance or grade it.
          </p>
        </GlassCard>
      ) : null}

      {data.rows.length === 0 ? (
        <GlassCard className="p-6">
          <p className="text-sm leading-relaxed">
            No students enrolled in this class yet — there is nobody to show here.
          </p>
        </GlassCard>
      ) : (
        <GlassCard className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-2xl text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="text-muted-foreground px-4 py-3 text-xs font-medium tracking-wide uppercase">
                    Student
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-xs font-medium tracking-wide uppercase">
                    Attendance
                  </th>
                  <th className="text-muted-foreground px-4 py-3 text-xs font-medium tracking-wide uppercase">
                    Risk
                  </th>
                  {data.assignments.map((a) => (
                    <th
                      key={a.id}
                      className="text-muted-foreground px-4 py-3 text-xs font-medium tracking-wide uppercase"
                    >
                      <span className="block max-w-40 truncate" title={a.title}>
                        {a.title}
                      </span>
                      <span className="mt-0.5 block font-normal normal-case">
                        Due {formatWallClockDate(a.dueDate)}
                        {a.totalMarks !== null ? ` · ${a.totalMarks} marks` : ''} ·{' '}
                        <button
                          type="button"
                          className="text-primary underline-offset-2 hover:underline"
                          onClick={() => router.push(`/faculty/assignments/${a.id}/grade`)}
                        >
                          {data.canWrite ? 'Grade' : 'View'}
                        </button>
                        {a.status === 'CLOSED' ? (
                          <Badge
                            variant="outline"
                            className="ml-1 border-neutral-200 bg-neutral-500 text-neutral-700 dark:border-neutral-700 dark:text-neutral-400"
                          >
                            Closed
                          </Badge>
                        ) : null}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.studentId} className="border-b last:border-b-0">
                    <td className="px-4 py-3">
                      <p className="font-medium whitespace-nowrap">{row.studentName}</p>
                      {row.rollNumber ? (
                        <p className="text-muted-foreground text-xs">{row.rollNumber}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.total > 0 ? (
                        <>
                          {row.attendancePct}%{' '}
                          <span className="text-muted-foreground text-xs">
                            ({row.attended}/{row.total})
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {row.atRisk ? (
                        <Badge
                          variant="outline"
                          className="border-neutral-200 bg-neutral-100 text-neutral-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                        >
                          At risk
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    {data.assignments.map((a) => {
                      // subs[a.id] is set for every assignment in the
                      // row loop above, so this is always defined.
                      const sub = row.submissions[a.id]
                      return (
                        <td key={a.id} className="px-4 py-3">
                          <Badge variant="outline" className={cn(statusStyle[sub.status])}>
                            {statusLabel[sub.status]}
                          </Badge>
                          {sub.status === 'graded' ? (
                            <p className="text-muted-foreground mt-1 text-xs whitespace-nowrap">
                              {gradeText(sub)}
                            </p>
                          ) : null}
                          {sub.status === 'submitted' || sub.status === 'late' ? (
                            <p className="text-muted-foreground mt-1 text-xs whitespace-nowrap">
                              {sub.submittedAt ? formatWallClockDate(sub.submittedAt) : ''}
                            </p>
                          ) : null}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </GlassCard>
      )}

      {data.totalPages > 1 ? <Pagination page={data.page} totalPages={data.totalPages} /> : null}
    </div>
  )
}
