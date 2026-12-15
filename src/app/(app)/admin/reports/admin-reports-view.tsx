'use client'

import {
  CalendarCheck,
  ClipboardList,
  Download,
  FileText,
  Filter,
  MessageSquareWarning,
} from 'lucide-react'

import { cn } from '@/lib/utils'
import type {
  AssignmentReportRow,
  AttendanceReportRow,
  ComplaintReportRow,
} from '@/lib/admin-reports'
import { useFilterParams } from '@/components/shared/use-filter-params'
import { PageHeader } from '@/components/shared/page-header'
import { GlassCard } from '@/components/shared/glass-card'
import { Button, buttonVariants } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const CATEGORY_FILTERS = [
  { label: 'All categories', key: 'all' },
  { label: 'Hostel', key: 'HOSTEL' },
  { label: 'Academic', key: 'ACADEMIC' },
  { label: 'Infrastructure', key: 'INFRASTRUCTURE' },
  { label: 'Mess', key: 'MESS' },
  { label: 'Other', key: 'OTHER' },
] as const

type CategoryKey = (typeof CATEGORY_FILTERS)[number]['key']

const categoryLabel: Record<string, string> = {
  HOSTEL: 'Hostel',
  ACADEMIC: 'Academic',
  INFRASTRUCTURE: 'Infrastructure',
  MESS: 'Mess',
  OTHER: 'Other',
}

const assignmentStatusStyle: Record<'PUBLISHED' | 'CLOSED', string> = {
  PUBLISHED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
  CLOSED:
    'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 border-neutral-200 dark:border-neutral-700',
}

function formatHours(value: number | null): string {
  return value === null ? '—' : `${value}h`
}

function exportHref(
  report: 'attendance' | 'complaints' | 'assignments',
  filters: { termId: string; subjectId: string; from: string; to: string; category: string },
): string {
  const params = new URLSearchParams({ report })
  if (report !== 'complaints') {
    if (filters.termId) params.set('termId', filters.termId)
    if (filters.subjectId) params.set('subjectId', filters.subjectId)
  } else {
    params.set('from', filters.from)
    params.set('to', filters.to)
    if (filters.category !== 'all') params.set('category', filters.category)
  }
  return `/api/admin/reports?${params.toString()}`
}

export function AdminReportsView({
  scope,
  terms,
  subjects,
  selectedTermId,
  activeTermId,
  attendance,
  complaints,
  assignments,
  filters,
}: {
  scope: {
    isHod: boolean
    departmentName: string | null
    collegeName: string
    attendanceThreshold: number
  }
  terms: { id: string; name: string; isActive: boolean }[]
  subjects: { id: string; code: string; name: string }[]
  selectedTermId: string | null
  /** The college's active term. The Marks CSV route only serves HoD
   * callers for active-term assignments, so the link is hidden for
   * HoD rows whenever the selected term is not the active one. */
  activeTermId: string | null
  attendance: { rows: AttendanceReportRow[]; termName: string | null }
  complaints: { rows: ComplaintReportRow[]; from: string; to: string }
  assignments: { rows: AssignmentReportRow[]; termName: string | null }
  filters: { termId: string; subjectId: string; from: string; to: string; category: string }
}) {
  const { pushParams } = useFilterParams('')
  const termName = attendance.termName ?? assignments.termName ?? 'No term'
  // Every assignment row is for the selected term, so one page-level
  // check covers the Marks CSV link: an HoD only ever gets it for
  // the active term (the route 403s otherwise); admins always get it.
  const showMarksCsv = !scope.isHod || (activeTermId !== null && selectedTermId === activeTermId)

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="Reports"
        description={`Attendance, complaint resolution and assignment completion for ${scope.collegeName} — the same numbers as the underlying pages, exportable as CSV.`}
      />

      {scope.isHod ? (
        <GlassCard className="p-4">
          <p className="text-sm leading-relaxed">
            Showing your department
            {scope.departmentName ? ` (${scope.departmentName})` : ''} only — college-wide reports
            are for college admins.
          </p>
        </GlassCard>
      ) : null}

      <GlassCard className="p-4">
        <div className="flex flex-wrap items-center gap-3">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Filter className="h-3.5 w-3.5" />
              {terms.find((t) => t.id === selectedTermId)?.name ?? termName}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Term</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={selectedTermId ?? ''}
                onValueChange={(v) => pushParams({ termId: v, subjectId: undefined })}
              >
                {terms.map((t) => (
                  <DropdownMenuRadioItem key={t.id} value={t.id}>
                    {t.name}
                    {t.isActive ? ' (active)' : ''}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Filter className="h-3.5 w-3.5" />
              {filters.subjectId
                ? (subjects.find((s) => s.id === filters.subjectId)?.code ?? 'Subject')
                : 'All subjects'}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Subject</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={filters.subjectId || 'all'}
                onValueChange={(v) => pushParams({ subjectId: v === 'all' ? undefined : v })}
              >
                <DropdownMenuRadioItem value="all">All subjects</DropdownMenuRadioItem>
                {subjects.map((s) => (
                  <DropdownMenuRadioItem key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex flex-wrap items-center gap-2">
            <label className="text-muted-foreground text-xs font-medium" htmlFor="report-from">
              Complaints from
            </label>
            <Input
              id="report-from"
              type="date"
              value={filters.from}
              onChange={(e) => pushParams({ from: e.target.value || undefined })}
              className="w-auto"
            />
            <label className="text-muted-foreground text-xs font-medium" htmlFor="report-to">
              to
            </label>
            <Input
              id="report-to"
              type="date"
              value={filters.to}
              onChange={(e) => pushParams({ to: e.target.value || undefined })}
              className="w-auto"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Filter className="h-3.5 w-3.5" />
              {CATEGORY_FILTERS.find((f) => f.key === filters.category)?.label ?? 'All categories'}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>Category</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={filters.category as CategoryKey}
                onValueChange={(v) => pushParams({ category: v === 'all' ? undefined : v })}
              >
                {CATEGORY_FILTERS.map((f) => (
                  <DropdownMenuRadioItem key={f.key} value={f.key}>
                    {f.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </GlassCard>

      {/* Attendance by class / subject */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <CalendarCheck className="text-primary h-4 w-4" />
            Attendance — {termName}
          </h2>
          <a
            href={exportHref('attendance', filters)}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
        {attendance.rows.length === 0 ? (
          <GlassCard className="p-6">
            <p className="text-sm leading-relaxed">No data for this filter yet.</p>
          </GlassCard>
        ) : (
          <GlassCard className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Section</TableHead>
                  <TableHead className="text-right">Enrolled</TableHead>
                  <TableHead className="text-right">Sessions held</TableHead>
                  <TableHead className="text-right">Avg attendance %</TableHead>
                  <TableHead className="text-right">At-risk students</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {attendance.rows.map((r) => (
                  <TableRow key={`${r.subjectId}:${r.sectionId}`}>
                    <TableCell>
                      <span className="font-medium">{r.subjectCode}</span>
                      <span className="text-muted-foreground block text-xs">{r.subjectName}</span>
                    </TableCell>
                    <TableCell>{r.sectionName}</TableCell>
                    <TableCell className="text-right">{r.enrolledCount}</TableCell>
                    <TableCell className="text-right">{r.sessionsHeld}</TableCell>
                    <TableCell className="text-right">
                      {r.avgAttendancePct}%
                      {r.avgAttendancePct < scope.attendanceThreshold ? (
                        <span className="text-muted-foreground block text-xs">
                          below {scope.attendanceThreshold}% threshold
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {r.atRiskCount > 0 ? (
                        <Badge
                          variant="outline"
                          className="border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400"
                        >
                          {r.atRiskCount}
                        </Badge>
                      ) : (
                        '0'
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </GlassCard>
        )}
      </section>

      {/* Complaint resolution times */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <MessageSquareWarning className="text-primary h-4 w-4" />
            Complaint resolution — {complaints.from} to {complaints.to}
          </h2>
          <a
            href={exportHref('complaints', filters)}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
        {complaints.rows.every((r) => r.filed === 0) ? (
          <GlassCard className="p-6">
            <p className="text-sm leading-relaxed">No data for this filter yet.</p>
          </GlassCard>
        ) : (
          <GlassCard className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Category</TableHead>
                  <TableHead className="text-right">Filed</TableHead>
                  <TableHead className="text-right">Resolved</TableHead>
                  <TableHead className="text-right">Closed</TableHead>
                  <TableHead className="text-right">Median resolution (hours)</TableHead>
                  <TableHead className="text-right">Mean resolution (hours)</TableHead>
                  <TableHead className="text-right">Overdue</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {complaints.rows.map((r) => (
                  <TableRow key={r.category}>
                    <TableCell className="font-medium">{categoryLabel[r.category]}</TableCell>
                    <TableCell className="text-right">{r.filed}</TableCell>
                    <TableCell className="text-right">{r.resolved}</TableCell>
                    <TableCell className="text-right">{r.closed}</TableCell>
                    <TableCell className="text-right">{formatHours(r.medianHours)}</TableCell>
                    <TableCell className="text-right">{formatHours(r.meanHours)}</TableCell>
                    <TableCell className="text-right">
                      {r.overdue > 0 ? (
                        <Badge
                          variant="outline"
                          className="border-neutral-200 bg-neutral-100 text-neutral-600 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-400"
                        >
                          {r.overdue}
                        </Badge>
                      ) : (
                        '0'
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </GlassCard>
        )}
        <p className="text-muted-foreground text-xs">
          Resolution time runs from filing to the first time a complaint was marked resolved.
          Overdue counts complaints resolved after their SLA due time, or still open past it.
        </p>
      </section>

      {/* Assignment completion */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <ClipboardList className="text-primary h-4 w-4" />
            Assignment completion — {termName}
          </h2>
          <a
            href={exportHref('assignments', filters)}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
        </div>
        {assignments.rows.length === 0 ? (
          <GlassCard className="p-6">
            <p className="text-sm leading-relaxed">No data for this filter yet.</p>
          </GlassCard>
        ) : (
          <GlassCard className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Assignment</TableHead>
                  <TableHead>Section</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Enrolled</TableHead>
                  <TableHead className="text-right">Submitted</TableHead>
                  <TableHead className="text-right">Late</TableHead>
                  <TableHead className="text-right">Graded</TableHead>
                  <TableHead className="text-right">Released</TableHead>
                  <TableHead className="text-right">Avg marks (released)</TableHead>
                  {showMarksCsv ? <TableHead /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {assignments.rows.map((r) => (
                  <TableRow key={r.assignmentId}>
                    <TableCell>
                      <span className="font-medium">{r.title}</span>
                      <span className="text-muted-foreground block text-xs">
                        {r.subjectCode} · {r.subjectName}
                      </span>
                    </TableCell>
                    <TableCell>{r.sectionName ?? 'All sections'}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className={cn(assignmentStatusStyle[r.status])}>
                        {r.status === 'PUBLISHED' ? 'Published' : 'Closed'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{r.enrolled}</TableCell>
                    <TableCell className="text-right">{r.submitted}</TableCell>
                    <TableCell className="text-right">{r.late}</TableCell>
                    <TableCell className="text-right">{r.graded}</TableCell>
                    <TableCell className="text-right">{r.released}</TableCell>
                    <TableCell className="text-right">
                      {r.avgMarks === null ? '—' : r.avgMarks.toFixed(1)}
                    </TableCell>
                    {showMarksCsv ? (
                      <TableCell className="text-right">
                        <a
                          href={`/api/faculty/assignments/${r.assignmentId}/marks.csv`}
                          className={cn(buttonVariants({ variant: 'ghost', size: 'xs' }))}
                        >
                          <FileText className="h-3 w-3" /> Marks CSV
                        </a>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </GlassCard>
        )}
        <p className="text-muted-foreground text-xs">
          Average marks use released grades only. Drafts are not listed. The Marks CSV link exports
          the per-student marks for that assignment.
        </p>
      </section>
    </div>
  )
}
