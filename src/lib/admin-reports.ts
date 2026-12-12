import 'server-only'

import { cache } from 'react'

import Papa from 'papaparse'

import type { ComplaintCategory, Prisma } from '@prisma/client'
import { Prisma as PrismaNamespace } from '@prisma/client'

import { prisma } from './prisma'
import { impersonationMarker, type AuthContext } from './auth-server'
import { getCollegeSettings } from './college-settings'
import { pct, isAtRisk } from './attendance'
import { writeAudit } from './auth-lockout'
import { bestEffort } from './action-result'

// Reports data-access layer (Phase 2, A6). Read-only aggregations
// over AttendanceRecord / AttendanceSession, Complaint +
// ComplaintHistory, and Assignment + Submission + Grade — one page,
// three sections, each with a CSV export. Every query is scoped by
// college_id; HoD callers are scoped to their department (subjects
// for attendance/assignments, the raiser's department for
// complaints). Students and faculty never reach this module: the
// page and the export route both refuse them before calling it.
//
// Aggregation is server-side: counts come from Prisma groupBy, and
// the attendance per-student grouping is a single SQL GROUP BY —
// Prisma's groupBy cannot group by a relation's columns
// (session.subjectId), so the (subject, section, student, status)
// grouping is raw SQL. Only the grouped counts cross into JS; no raw
// attendance record is ever loaded.

// ---------------------------------------------------------------------------
// Scope — college admin (whole college) or HoD (department).
// ---------------------------------------------------------------------------

export type ReportsScope = {
  collegeId: string
  collegeName: string
  attendanceThreshold: number
  /** HoD viewing department-scoped reports (false for a plain admin).
   * A caller holding both roles is treated as an admin — the wider
   * scope wins, and the HoD note is not shown. */
  isHod: boolean
  department: { id: string; name: string } | null
  /** The active term, when the college has one. */
  term: { id: string; name: string; startDate: Date; endDate: Date } | null
  terms: { id: string; name: string; isActive: boolean; startDate: Date; endDate: Date }[]
}

export const getReportsScope = cache(async (ctx: AuthContext): Promise<ReportsScope | null> => {
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  const isHod = ctx.roles.includes('HOD') && !isAdmin
  if ((!isAdmin && !isHod) || !ctx.collegeId) return null
  const collegeId = ctx.collegeId

  const [college, terms, user] = await Promise.all([
    prisma.college.findUnique({
      where: { id: collegeId },
      select: { name: true, attendanceThreshold: true },
    }),
    prisma.term.findMany({
      where: { collegeId },
      select: { id: true, name: true, isActive: true, startDate: true, endDate: true },
      orderBy: { startDate: 'desc' },
    }),
    prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { departmentId: true },
    }),
  ])
  if (!college) return null

  let department: ReportsScope['department'] = null
  if (isHod && user?.departmentId) {
    const d = await prisma.department.findUnique({
      where: { id: user.departmentId },
      select: { id: true, name: true },
    })
    if (d) department = d
  }
  // An HoD with no department attached must not fall through to
  // college-wide data: fail closed (null) like getFacultyScope does
  // for a caller with no scope. The page and the export route render
  // a "no department attached" state for this case. An HoD scope
  // always carries a department from here on.
  if (isHod && !department) return null

  const active = terms.find((t) => t.isActive) ?? null
  return {
    collegeId,
    collegeName: college.name,
    attendanceThreshold: college.attendanceThreshold,
    isHod,
    department,
    term: active
      ? {
          id: active.id,
          name: active.name,
          startDate: active.startDate,
          endDate: active.endDate,
        }
      : null,
    terms: terms.map((t) => ({
      id: t.id,
      name: t.name,
      isActive: t.isActive,
      startDate: t.startDate,
      endDate: t.endDate,
    })),
  }
})

/** Subjects of one term inside the caller's scope — the subject
 * filter options for the attendance and assignment reports. */
export async function getReportSubjects(
  scope: ReportsScope,
  termId: string,
): Promise<{ id: string; code: string; name: string }[]> {
  return prisma.subject.findMany({
    where: {
      collegeId: scope.collegeId,
      termId,
      ...(scope.isHod && scope.department ? { departmentId: scope.department.id } : {}),
    },
    select: { id: true, code: true, name: true },
    orderBy: { code: 'asc' },
  })
}

/** The term a filter resolves to: the requested term when it belongs
 * to this college, else the active term, else null (a college with no
 * terms has no reportable data). */
export function resolveReportTerm(
  scope: ReportsScope,
  termId?: string,
): { id: string; name: string; startDate: Date; endDate: Date } | null {
  if (termId) {
    const found = scope.terms.find((t) => t.id === termId)
    if (found) return found
  }
  return scope.term
}

// ---------------------------------------------------------------------------
// Shared filter parsing (page and export route use the same rules, so
// an export always contains the rows on screen).
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseDateParam(value: string | undefined): string | undefined {
  return value && DATE_RE.test(value) ? value : undefined
}

export function parseReportParams(params: {
  termId?: string
  subjectId?: string
  from?: string
  to?: string
  category?: string
}): {
  termId?: string
  subjectId?: string
  from?: string
  to?: string
  category?: ComplaintCategory
} {
  const category =
    params.category &&
    ['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER'].includes(params.category)
      ? (params.category as ComplaintCategory)
      : undefined
  return {
    termId: params.termId || undefined,
    subjectId: params.subjectId || undefined,
    from: parseDateParam(params.from),
    to: parseDateParam(params.to),
    category,
  }
}

// ---------------------------------------------------------------------------
// Attendance report — per subject + section.
// ---------------------------------------------------------------------------

export type AttendanceReportRow = {
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  enrolledCount: number
  sessionsHeld: number
  /** Class-level rate: attended records / counted records across the
   * whole class (PRESENT + LATE over PRESENT + ABSENT + LATE —
   * EXCUSED excluded from both sides, per attendance.ts). This is
   * not the mean of the students' percentages: a student who joined
   * late has fewer sessions, and the class rate weights every held
   * session equally. */
  avgAttendancePct: number
  atRiskCount: number
}

export const ATTENDANCE_COLUMNS = [
  'Subject',
  'Section',
  'Enrolled',
  'Sessions held',
  'Avg attendance %',
  'At-risk students',
]

export async function getAttendanceReport(
  scope: ReportsScope,
  filter: { termId?: string; subjectId?: string },
): Promise<{ rows: AttendanceReportRow[]; termName: string | null }> {
  const term = resolveReportTerm(scope, filter.termId)
  if (!term) return { rows: [], termName: null }
  const subjects = await getReportSubjects(scope, term.id)
  const subjectIds = subjects
    .filter((s) => !filter.subjectId || s.id === filter.subjectId)
    .map((s) => s.id)
  if (subjectIds.length === 0) return { rows: [], termName: term.name }
  const subjectById = new Map(subjects.map((s) => [s.id, s]))

  const [enrolments, sessions, recordGroups] = await Promise.all([
    prisma.enrolment.groupBy({
      by: ['subjectId', 'sectionId'],
      where: {
        collegeId: scope.collegeId,
        termId: term.id,
        status: 'ACTIVE',
        subjectId: { in: subjectIds },
      },
      _count: { _all: true },
    }),
    prisma.attendanceSession.groupBy({
      by: ['subjectId', 'sectionId'],
      where: {
        collegeId: scope.collegeId,
        termId: term.id,
        deletedAt: null,
        subjectId: { in: subjectIds },
      },
      _count: { _all: true },
    }),
    // One grouped query for every record in scope: (class, student,
    // status) → count. Grouping in SQL, not in memory over all rows.
    prisma.$queryRaw<
      { subjectId: string; sectionId: string; studentId: string; status: string; count: number }[]
    >(PrismaNamespace.sql`
      SELECT s."subjectId" AS "subjectId", s."sectionId" AS "sectionId",
             r."studentId" AS "studentId", r.status AS "status",
             COUNT(*)::int AS "count"
      FROM attendance_records r
      JOIN attendance_sessions s ON s.id = r."sessionId"
      WHERE r."collegeId" = ${scope.collegeId}
        AND r."deletedAt" IS NULL
        AND s."termId" = ${term.id}
        AND s."deletedAt" IS NULL
        AND s."subjectId" IN (${PrismaNamespace.join(subjectIds)})
      GROUP BY s."subjectId", s."sectionId", r."studentId", r.status
    `),
  ])

  // Section names for the classes that have enrolments or sessions.
  const pairKeys = new Set<string>()
  for (const e of enrolments) pairKeys.add(`${e.subjectId}:${e.sectionId}`)
  for (const s of sessions) pairKeys.add(`${s.subjectId}:${s.sectionId}`)
  const sectionIds = [...new Set([...pairKeys].map((k) => k.split(':')[1]))]
  const sectionRows = await prisma.section.findMany({
    where: { id: { in: sectionIds } },
    select: { id: true, name: true },
  })
  const sectionNameById = new Map(sectionRows.map((s) => [s.id, s.name]))

  // Per class: status counts (class rate) and per-student counts
  // (at-risk flags — strictly below threshold, per attendance.ts).
  type StatusCounts = { present: number; absent: number; late: number }
  const classCounts = new Map<string, StatusCounts>()
  const studentCounts = new Map<string, StatusCounts>()
  for (const g of recordGroups) {
    const classKey = `${g.subjectId}:${g.sectionId}`
    const cc = classCounts.get(classKey) ?? { present: 0, absent: 0, late: 0 }
    const sc = studentCounts.get(`${classKey}:${g.studentId}`) ?? {
      present: 0,
      absent: 0,
      late: 0,
    }
    if (g.status === 'PRESENT') {
      cc.present += g.count
      sc.present += g.count
    } else if (g.status === 'ABSENT') {
      cc.absent += g.count
      sc.absent += g.count
    } else if (g.status === 'LATE') {
      cc.late += g.count
      sc.late += g.count
    }
    // EXCUSED is excluded from both sides — never counted.
    classCounts.set(classKey, cc)
    studentCounts.set(`${classKey}:${g.studentId}`, sc)
  }

  const atRiskByClass = new Map<string, number>()
  for (const [key, c] of studentCounts) {
    const classKey = key.slice(0, key.lastIndexOf(':'))
    const total = c.present + c.absent + c.late
    if (isAtRisk(c.present + c.late, total, scope.attendanceThreshold)) {
      atRiskByClass.set(classKey, (atRiskByClass.get(classKey) ?? 0) + 1)
    }
  }

  const enrolledByPair = new Map(
    enrolments.map((e) => [`${e.subjectId}:${e.sectionId}`, e._count._all]),
  )
  const sessionsByPair = new Map(
    sessions.map((s) => [`${s.subjectId}:${s.sectionId}`, s._count._all]),
  )

  const rows: AttendanceReportRow[] = [...pairKeys]
    .map((key) => {
      const [subjectId, sectionId] = key.split(':')
      const subject = subjectById.get(subjectId)
      if (!subject) return null
      const c = classCounts.get(key) ?? { present: 0, absent: 0, late: 0 }
      const total = c.present + c.absent + c.late
      return {
        subjectId,
        subjectCode: subject.code,
        subjectName: subject.name,
        sectionId,
        sectionName: sectionNameById.get(sectionId) ?? '—',
        enrolledCount: enrolledByPair.get(key) ?? 0,
        sessionsHeld: sessionsByPair.get(key) ?? 0,
        avgAttendancePct: pct(c.present + c.late, total),
        atRiskCount: atRiskByClass.get(key) ?? 0,
      }
    })
    .filter((r): r is AttendanceReportRow => r !== null)
    .sort((a, b) =>
      a.subjectCode === b.subjectCode
        ? a.sectionName.localeCompare(b.sectionName)
        : a.subjectCode.localeCompare(b.subjectCode),
    )
  return { rows, termName: term.name }
}

export function attendanceReportToCsv(rows: AttendanceReportRow[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      Subject: `${r.subjectCode} — ${r.subjectName}`,
      Section: r.sectionName,
      Enrolled: r.enrolledCount,
      'Sessions held': r.sessionsHeld,
      'Avg attendance %': r.avgAttendancePct,
      'At-risk students': r.atRiskCount,
    })),
    { columns: ATTENDANCE_COLUMNS },
  )
}

// ---------------------------------------------------------------------------
// Complaint resolution report — per category.
// ---------------------------------------------------------------------------

export type ComplaintReportRow = {
  category: ComplaintCategory
  filed: number
  resolved: number
  closed: number
  /** Hours from createdAt to the first RESOLVED history row; null
   * when nothing in this category was resolved in the window. */
  medianHours: number | null
  meanHours: number | null
  /** Breached SLA: resolved after the due time, or still open past
   * it. The due time is slaDueAt when set (A4 sets it at filing and
   * backfills it on first staff open); for older complaints it is
   * createdAt + the category's SLA hours from settings. */
  overdue: number
}

export const COMPLAINT_COLUMNS = [
  'Category',
  'Filed',
  'Resolved',
  'Closed',
  'Median resolution (hours)',
  'Mean resolution (hours)',
  'Overdue',
]

const COMPLAINT_CATEGORIES: ComplaintCategory[] = [
  'HOSTEL',
  'ACADEMIC',
  'INFRASTRUCTURE',
  'MESS',
  'OTHER',
]

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const raw = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Math.round(raw * 10) / 10
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10
}

export async function getComplaintReport(
  scope: ReportsScope,
  filter: { termId?: string; from?: string; to?: string; category?: ComplaintCategory },
): Promise<{
  rows: ComplaintReportRow[]
  from: string
  to: string
}> {
  // Default window: the selected term so far (term start → today, or
  // the term end when it is earlier). The caller may narrow it with
  // from/to; an invalid date falls back to the default. With no term
  // at all, the window is today only.
  const term = resolveReportTerm(scope, filter.termId)
  const today = new Date().toISOString().slice(0, 10)
  const defaultFrom = term ? term.startDate.toISOString().slice(0, 10) : today
  const defaultTo = term
    ? term.endDate.toISOString().slice(0, 10) < today
      ? term.endDate.toISOString().slice(0, 10)
      : today
    : today
  const from = filter.from && filter.from <= (filter.to ?? defaultTo) ? filter.from : defaultFrom
  const to = filter.to && filter.to >= from ? filter.to : defaultTo
  // A from/to pair that is still inverted (e.g. from after the term
  // end with no to given) means "no data" by accident, not by choice
  // — fall back to the whole default window instead.
  const [safeFrom, safeTo] = from <= to ? [from, to] : [defaultFrom, defaultTo]
  const fromDate = new Date(`${safeFrom}T00:00:00.000Z`)
  const toExclusive = new Date(`${safeTo}T00:00:00.000Z`)
  toExclusive.setUTCDate(toExclusive.getUTCDate() + 1)

  const settings = await getCollegeSettings(scope.collegeId)
  const categories = filter.category ? [filter.category] : COMPLAINT_CATEGORIES

  const complaints = await prisma.complaint.findMany({
    where: {
      collegeId: scope.collegeId,
      deletedAt: null,
      category: { in: categories },
      createdAt: { gte: fromDate, lt: toExclusive },
      ...(scope.isHod && scope.department
        ? { raisedBy: { departmentId: scope.department.id } }
        : {}),
    },
    select: { id: true, category: true, status: true, createdAt: true, slaDueAt: true },
  })

  // No complaints match: the screen shows "No data for this filter
  // yet." and the export is headers only (the spec's error-state
  // rule) — not five zero rows.
  if (complaints.length === 0) return { rows: [], from: safeFrom, to: safeTo }

  // First resolution per complaint: the earliest history row whose
  // toStatus is RESOLVED. The FILED row is excluded — the seed writes
  // the complaint's final status into the FILED row's toStatus, so a
  // seeded RESOLVED complaint's FILED row already says RESOLVED at
  // createdAt and would fake a zero-hour resolution. A4 writes real
  // transitions as STATUS_CHANGED (or RESOLVED) rows; both count.
  const history =
    complaints.length === 0
      ? []
      : await prisma.complaintHistory.findMany({
          where: {
            collegeId: scope.collegeId,
            complaintId: { in: complaints.map((c) => c.id) },
            toStatus: 'RESOLVED',
            action: { not: 'FILED' },
          },
          select: { complaintId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
  const resolvedAtById = new Map<string, Date>()
  for (const h of history) {
    if (!resolvedAtById.has(h.complaintId)) resolvedAtById.set(h.complaintId, h.createdAt)
  }

  const now = new Date()
  const rows: ComplaintReportRow[] = categories.map((category) => {
    const inCategory = complaints.filter((c) => c.category === category)
    const durations: number[] = []
    let overdue = 0
    for (const c of inCategory) {
      const resolvedAt = resolvedAtById.get(c.id)
      if (resolvedAt) durations.push((+resolvedAt - +c.createdAt) / 3600000)
      const slaHours = settings.complaintSlaHours[category]
      const dueAt = c.slaDueAt ?? new Date(c.createdAt.getTime() + slaHours * 3600000)
      if ((resolvedAt ?? now) > dueAt) overdue += 1
    }
    return {
      category,
      filed: inCategory.length,
      resolved: durations.length,
      closed: inCategory.filter((c) => c.status === 'CLOSED').length,
      medianHours: median(durations),
      meanHours: mean(durations),
      overdue,
    }
  })
  return { rows, from: safeFrom, to: safeTo }
}

export function complaintReportToCsv(rows: ComplaintReportRow[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      Category: r.category,
      Filed: r.filed,
      Resolved: r.resolved,
      Closed: r.closed,
      'Median resolution (hours)': r.medianHours ?? '',
      'Mean resolution (hours)': r.meanHours ?? '',
      Overdue: r.overdue,
    })),
    { columns: COMPLAINT_COLUMNS },
  )
}

// ---------------------------------------------------------------------------
// Assignment completion report — per assignment.
// ---------------------------------------------------------------------------

export type AssignmentReportRow = {
  assignmentId: string
  title: string
  subjectCode: string
  subjectName: string
  sectionName: string | null
  status: 'PUBLISHED' | 'CLOSED'
  enrolled: number
  submitted: number
  late: number
  graded: number
  released: number
  /** Mean marks over released grades that carry marks; null when no
   * released grade has marks. Unreleased grades never count. */
  avgMarks: number | null
}

export const ASSIGNMENT_COLUMNS = [
  'Assignment',
  'Subject',
  'Section',
  'Status',
  'Enrolled',
  'Submitted',
  'Late',
  'Graded',
  'Released',
  'Avg marks (released)',
]

export async function getAssignmentReport(
  scope: ReportsScope,
  filter: { termId?: string; subjectId?: string },
): Promise<{ rows: AssignmentReportRow[]; termName: string | null }> {
  const term = resolveReportTerm(scope, filter.termId)
  if (!term) return { rows: [], termName: null }
  const subjects = await getReportSubjects(scope, term.id)
  const subjectIds = subjects
    .filter((s) => !filter.subjectId || s.id === filter.subjectId)
    .map((s) => s.id)
  if (subjectIds.length === 0) return { rows: [], termName: term.name }

  // Drafts are excluded: students never see them, so they have no
  // completion story. CLOSED assignments stay — they were published
  // and students submitted to them.
  const assignments = await prisma.assignment.findMany({
    where: {
      collegeId: scope.collegeId,
      termId: term.id,
      status: { in: ['PUBLISHED', 'CLOSED'] },
      deletedAt: null,
      subjectId: { in: subjectIds },
    },
    select: {
      id: true,
      title: true,
      status: true,
      subjectId: true,
      sectionId: true,
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
    },
    orderBy: [{ subject: { code: 'asc' } }, { title: 'asc' }],
  })
  if (assignments.length === 0) return { rows: [], termName: term.name }
  const assignmentIds = assignments.map((a) => a.id)

  const [enrolments, submitted, late, grades] = await Promise.all([
    prisma.enrolment.groupBy({
      by: ['subjectId', 'sectionId'],
      where: {
        collegeId: scope.collegeId,
        termId: term.id,
        status: 'ACTIVE',
        subjectId: { in: subjectIds },
      },
      _count: { _all: true },
    }),
    prisma.submission.groupBy({
      by: ['assignmentId'],
      where: { assignmentId: { in: assignmentIds }, collegeId: scope.collegeId, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.submission.groupBy({
      by: ['assignmentId'],
      where: {
        assignmentId: { in: assignmentIds },
        collegeId: scope.collegeId,
        deletedAt: null,
        isLate: true,
      },
      _count: { _all: true },
    }),
    prisma.grade.findMany({
      where: {
        deletedAt: null,
        submission: { assignmentId: { in: assignmentIds }, deletedAt: null },
      },
      select: {
        marks: true,
        released: true,
        submission: { select: { assignmentId: true } },
      },
    }),
  ])

  const enrolledByPair = new Map(
    enrolments.map((e) => [`${e.subjectId}:${e.sectionId}`, e._count._all]),
  )
  const submittedById = new Map(submitted.map((s) => [s.assignmentId, s._count._all]))
  const lateById = new Map(late.map((s) => [s.assignmentId, s._count._all]))
  const gradeStats = new Map<string, { graded: number; released: number; marks: number[] }>()
  for (const g of grades) {
    const id = g.submission.assignmentId
    const stats = gradeStats.get(id) ?? { graded: 0, released: 0, marks: [] }
    stats.graded += 1
    if (g.released) {
      stats.released += 1
      if (g.marks !== null) stats.marks.push(Number(g.marks))
    }
    gradeStats.set(id, stats)
  }

  const rows: AssignmentReportRow[] = assignments.map((a) => {
    // A section-less assignment (schema allows it) enrols the whole
    // subject across sections.
    const enrolled = a.sectionId
      ? (enrolledByPair.get(`${a.subjectId}:${a.sectionId}`) ?? 0)
      : [...enrolledByPair.entries()]
          .filter(([key]) => key.startsWith(`${a.subjectId}:`))
          .reduce((sum, [, n]) => sum + n, 0)
    const stats = gradeStats.get(a.id) ?? { graded: 0, released: 0, marks: [] }
    return {
      assignmentId: a.id,
      title: a.title,
      subjectCode: a.subject.code,
      subjectName: a.subject.name,
      sectionName: a.section?.name ?? null,
      status: a.status as 'PUBLISHED' | 'CLOSED',
      enrolled,
      submitted: submittedById.get(a.id) ?? 0,
      late: lateById.get(a.id) ?? 0,
      graded: stats.graded,
      released: stats.released,
      avgMarks: mean(stats.marks),
    }
  })
  return { rows, termName: term.name }
}

export function assignmentReportToCsv(rows: AssignmentReportRow[]): string {
  return Papa.unparse(
    rows.map((r) => ({
      Assignment: r.title,
      Subject: `${r.subjectCode} — ${r.subjectName}`,
      Section: r.sectionName ?? '',
      Status: r.status,
      Enrolled: r.enrolled,
      Submitted: r.submitted,
      Late: r.late,
      Graded: r.graded,
      Released: r.released,
      'Avg marks (released)': r.avgMarks ?? '',
    })),
    { columns: ASSIGNMENT_COLUMNS },
  )
}

// ---------------------------------------------------------------------------
// Export — CSV bytes + audit. The page and the route share the same
// loaders and the same column definitions, so an export always
// contains the rows on screen.
// ---------------------------------------------------------------------------

export type ReportName = 'attendance' | 'complaints' | 'assignments'

export function reportFileName(report: ReportName): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
  return `${report}-report-${stamp}.csv`
}

export async function buildReportCsv(
  scope: ReportsScope,
  report: ReportName,
  filters: {
    termId?: string
    subjectId?: string
    from?: string
    to?: string
    category?: ComplaintCategory
  },
): Promise<string> {
  if (report === 'attendance') {
    const { rows } = await getAttendanceReport(scope, filters)
    return attendanceReportToCsv(rows)
  }
  if (report === 'complaints') {
    const { rows } = await getComplaintReport(scope, filters)
    return complaintReportToCsv(rows)
  }
  const { rows } = await getAssignmentReport(scope, filters)
  return assignmentReportToCsv(rows)
}

/** The export itself is the only audited action in this slice —
 * viewing a report writes nothing. Post-commit and best-effort by
 * the caller's contract: a failed audit row must not fail a
 * download that already succeeded. */
export async function auditReportExport(
  ctx: AuthContext,
  report: ReportName,
  filters: Prisma.InputJsonValue,
): Promise<void> {
  await bestEffort('audit REPORT_EXPORTED', () =>
    writeAudit({
      collegeId: ctx.collegeId,
      actorId: ctx.user.id,
      impersonation: impersonationMarker(ctx),
      action: 'REPORT_EXPORTED',
      entityType: 'Report',
      entityId: report,
      newValue: { report, filters },
    }),
  )
}
