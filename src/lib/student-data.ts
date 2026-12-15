import 'server-only'

import { cache } from 'react'

import type { ComplaintCategory, NotificationType, Prisma, Role } from '@prisma/client'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import { getAdminScope } from './admin-data'
import { getCollegeSettings, lateGraceMs, parseCollegeSettings } from './college-settings'
import { poweredByVisible, productNameOf } from './branding'
import { getSubscriptionState } from './subscription'
import { supportEmail as platformSupportEmail } from './site'
import { studentSlotWhere } from './timetable'
import { getFacultyScope, getFacultyShellCounts } from './faculty-data'
import { computeGpa, type GradeInput } from './grading'
import { assignmentIdFromStorageKey } from './files/storage'
import { formatBytes, initialsOf } from './utils'
import {
  countAttendance,
  fortnightlySeries,
  lecturesToRecover,
  pct,
  streakDays,
  weeklySeries,
  type AttendanceStatusValue,
} from './attendance'

// Student data-access layer (Phase 1, T2). ONE place where student
// pages read data — every query is scoped by college_id and, for
// students, by their own enrolment. Never trust the frontend.
//
// All dates cross the server/client boundary as ISO strings and all
// decimals as numbers, so client views receive plain JSON.

// ---------------------------------------------------------------------------
// Scope — the student's college, active term, enrolment, section.
// ---------------------------------------------------------------------------

export type EnrolledSubject = {
  id: string
  code: string
  name: string
  color: string | null
  credits: number | null
  facultyName: string | null
}

export type StudentScope = {
  collegeId: string
  collegeName: string
  attendanceThreshold: number
  term: { id: string; name: string; startDate: string; endDate: string }
  section: { id: string; name: string }
  batch: { id: string; name: string }
  department: { id: string; name: string }
  subjects: EnrolledSubject[]
  subjectIds: string[]
  sectionId: string
  /** Every section the student is enrolled in this term. Most students
   * have one; queries scope by this set so a second section's
   * timetable and assignments are not silently dropped. `section` /
   * `sectionId` are the primary (first) section, used for display and
   * for section-scoped uploads. */
  sectionIds: string[]
  /** Exact (subject, section) pairs the student is enrolled in this
   * term. Any query that joins subject and section must filter by
   * these pairs, never by the independent subjectIds/sectionIds sets
   * — the cross product would match another section's class (a student
   * in (CSC601, A) + (CSC602, B) must not see CSC601/B). */
  enrolmentPairs: { subjectId: string; sectionId: string }[]
  batchId: string
  departmentId: string
}

/**
 * Resolve the signed-in student's scope. Returns null when the user is
 * not a student, belongs to no college, or has no enrolment in the
 * active term — pages render a clear notice instead of crashing.
 *
 * Request-scoped cached (React `cache()`): the app layout and every
 * page call this once per request, and the scope object identity is
 * what lets the cached `gpaAndRank` below dedupe too.
 */
export const getStudentScope = cache(async (ctx: AuthContext): Promise<StudentScope | null> => {
  if (!ctx.roles.includes('STUDENT') || !ctx.collegeId) return null
  const collegeId = ctx.collegeId

  // College, active term and the student's department are independent
  // reads — run them together instead of one after another.
  const [college, term, user] = await Promise.all([
    prisma.college.findUnique({
      where: { id: collegeId },
      select: { name: true, attendanceThreshold: true },
    }),
    prisma.term.findFirst({
      where: { collegeId, isActive: true },
      select: { id: true, name: true, startDate: true, endDate: true },
    }),
    prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { departmentId: true },
    }),
  ])
  if (!college) return null
  if (!term) return null

  // Enrolments and department are independent once term/user resolve.
  const [enrolments, department] = await Promise.all([
    prisma.enrolment.findMany({
      where: { collegeId, studentId: ctx.user.id, termId: term.id, status: 'ACTIVE' },
      select: {
        subjectId: true,
        sectionId: true,
        batchId: true,
        subject: {
          select: { id: true, code: true, name: true, color: true, credits: true },
        },
        section: { select: { id: true, name: true } },
        batch: { select: { id: true, name: true } },
      },
      // Deterministic primary section: enrolments arrive in a stable
      // order, so "first" always means the same section.
      orderBy: [{ sectionId: 'asc' }, { subjectId: 'asc' }],
    }),
    user?.departmentId
      ? prisma.department.findUnique({
          where: { id: user.departmentId },
          select: { id: true, name: true },
        })
      : Promise.resolve(null),
  ])
  if (enrolments.length === 0) return null

  const section = enrolments[0].section
  const batch = enrolments[0].batch
  if (!section || !batch) return null
  if (!department) return null

  const subjectIds = [...new Set(enrolments.map((e) => e.subjectId))]
  const sectionIds = [...new Set(enrolments.map((e) => e.sectionId))]
  // One enrolment per (student, subject, term), so the pairs are
  // already unique — no dedupe needed.
  const enrolmentPairs = enrolments.map((e) => ({
    subjectId: e.subjectId,
    sectionId: e.sectionId,
  }))
  const facultyAssignments = await prisma.facultyAssignment.findMany({
    where: {
      collegeId,
      termId: term.id,
      sectionId: { in: sectionIds },
      subjectId: { in: subjectIds },
    },
    select: { subjectId: true, faculty: { select: { name: true } } },
    // "First section's faculty wins" below is only meaningful with a
    // stable order — match the enrolments ordering.
    orderBy: { sectionId: 'asc' },
  })
  const facultyBySubject = new Map<string, string>()
  for (const f of facultyAssignments) {
    // First section's faculty wins when two sections differ.
    if (!facultyBySubject.has(f.subjectId)) facultyBySubject.set(f.subjectId, f.faculty.name)
  }

  // A subject can appear once per section — dedupe it the way
  // subjectIds is deduped, keeping the first enrolment's row.
  const subjects: EnrolledSubject[] = []
  const seenSubjects = new Set<string>()
  for (const e of enrolments) {
    if (seenSubjects.has(e.subject.id)) continue
    seenSubjects.add(e.subject.id)
    subjects.push({
      id: e.subject.id,
      code: e.subject.code,
      name: e.subject.name,
      color: e.subject.color,
      credits: e.subject.credits,
      facultyName: facultyBySubject.get(e.subject.id) ?? null,
    })
  }

  return {
    collegeId,
    collegeName: college.name,
    attendanceThreshold: college.attendanceThreshold,
    term: {
      id: term.id,
      name: term.name,
      startDate: term.startDate.toISOString(),
      endDate: term.endDate.toISOString(),
    },
    section: { id: section.id, name: section.name },
    batch: { id: batch.id, name: batch.name },
    department: { id: department.id, name: department.name },
    subjects,
    subjectIds,
    sectionId: section.id,
    sectionIds,
    enrolmentPairs,
    batchId: batch.id,
    departmentId: department.id,
  }
})

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export function parsePageParam(raw: unknown): number {
  const n = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN
  return Number.isFinite(n) && n >= 1 ? n : 1
}

/** Parse a search-param enum value: the raw value when it is one of the
 * allowed values, otherwise the fallback. A repeated param
 * (?sort=a&sort=b) is never valid — search params arrive as
 * string | string[] | undefined. */
export function parseEnumParam<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T,
): T
export function parseEnumParam<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: undefined,
): T | undefined
export function parseEnumParam<T extends string>(
  raw: unknown,
  allowed: readonly T[],
  fallback: T | undefined,
): T | undefined {
  return typeof raw === 'string' && allowed.includes(raw as T) ? (raw as T) : fallback
}

/** Clamp the page BEFORE skipping: ?page=999 renders the last page,
 * not an empty list that claims to be it. */
export function paginate(
  total: number,
  page: number,
  pageSize: number,
): { totalPages: number; safePage: number; skip: number; take: number } {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)
  return { totalPages, safePage, skip: (safePage - 1) * pageSize, take: pageSize }
}

/**
 * The ONE attendance-records fetch every student page shares: same
 * scope (college, student, active term, not deleted), only the `select`
 * differs per page. Callers pass the select they need.
 */
async function attendanceRecordsForStudent<S extends Prisma.AttendanceRecordSelect>(
  scope: StudentScope,
  studentId: string,
  select: S,
  orderBy?: Prisma.AttendanceRecordOrderByWithRelationInput,
): Promise<Prisma.AttendanceRecordGetPayload<{ select: S }>[]> {
  return prisma.attendanceRecord.findMany({
    where: {
      collegeId: scope.collegeId,
      studentId,
      deletedAt: null,
      session: { termId: scope.term.id, deletedAt: null },
    },
    select,
    ...(orderBy ? { orderBy } : {}),
  })
}

// ---------------------------------------------------------------------------
// Assignment status — ONE definition, used by the dashboard, the
// assignments list and stat counts, and the shell badge, so the numbers
// always agree.
//
// Derived from the student's live submission (at most one per
// assignment) and the due date — it is not a column:
// - graded: a released grade exists on the submission.
// - submitted: a live submission exists, with no released grade.
// - overdue: no live submission and the due date has passed.
// - pending: no live submission and the due date has not passed.
// The definition covers PUBLISHED and CLOSED assignments alike: a
// CLOSED assignment still shows its derived status in the list, but
// the server rejects new submissions to it, so it is never offered in
// the submit picker.
// ---------------------------------------------------------------------------

type SubmissionForStatus = {
  grade?: { released: boolean } | null
} | null

export function assignmentStatusOf(
  submission: SubmissionForStatus | undefined,
  dueDate: Date,
  now: Date,
): AssignmentStatusView {
  if (submission?.grade?.released) return 'graded'
  if (submission) return 'submitted'
  return dueDate < now ? 'overdue' : 'pending'
}

/** Base filter for assignments visible to this student. Sectioned
 * assignments match only the student's exact (subject, section)
 * enrolment pairs — never the cross product of the two id sets, which
 * would show another section's class. College-wide assignments
 * (sectionId null) match on the subject alone. */
function assignmentBaseWhere(scope: StudentScope): Prisma.AssignmentWhereInput {
  return {
    collegeId: scope.collegeId,
    termId: scope.term.id,
    status: { in: ['PUBLISHED', 'CLOSED'] },
    deletedAt: null,
    OR: [
      { sectionId: null, subjectId: { in: scope.subjectIds } },
      ...scope.enrolmentPairs.map((p) => ({
        subjectId: p.subjectId,
        sectionId: p.sectionId,
      })),
    ],
  }
}

/** The derived status above, expressed as a SQL filter (one live
 * submission per assignment per student, so `some`/`none` are exact). */
function assignmentStatusWhere(
  status: AssignmentStatusView,
  studentId: string,
  now: Date,
): Prisma.AssignmentWhereInput {
  const live = { studentId, deletedAt: null }
  const graded = { ...live, grade: { released: true, deletedAt: null } }
  switch (status) {
    case 'graded':
      return { submissions: { some: graded } }
    case 'submitted':
      return {
        submissions: { some: live },
        NOT: { submissions: { some: graded } },
      }
    case 'overdue':
      return { submissions: { none: live }, dueDate: { lt: now } }
    case 'pending':
      return { submissions: { none: live }, dueDate: { gte: now } }
  }
}

/** Released grades for one student (marks/letters + subject credits). */
async function releasedGradesForStudent(
  collegeId: string,
  studentId: string,
): Promise<GradeInput[]> {
  const grades = await prisma.grade.findMany({
    where: {
      collegeId,
      released: true,
      deletedAt: null,
      submission: { studentId, deletedAt: null },
    },
    select: {
      gradeLetter: true,
      marks: true,
      totalMarks: true,
      submission: {
        select: { assignment: { select: { subject: { select: { credits: true } } } } },
      },
    },
  })
  return grades.map((g) => ({
    gradeLetter: g.gradeLetter,
    marks: g.marks === null ? null : Number(g.marks),
    totalMarks: g.totalMarks === null ? null : Number(g.totalMarks),
    credits: g.submission.assignment.subject.credits,
  }))
}

/**
 * GPA + rank for a student. Rank is the position among students in the
 * same batch who have at least one released grade (ties share the
 * rank); rankTotal is how many such students there are.
 *
 * Request-scoped cached (React `cache()`): the layout calls this
 * through getShellData and the page calls it again through its own
 * data function, and the batch-wide grade fetch must run once per
 * page load, not twice.
 */
const gpaAndRank = cache(
  async (
    scope: StudentScope,
    studentId: string,
  ): Promise<{ gpa: number | null; rank: number | null; rankTotal: number }> => {
    // Own grades and the batch roster are independent — fetch both
    // in one wave (perf pass 2026-12-15: dashboard load).
    const [myGrades, batchRows] = await Promise.all([
      releasedGradesForStudent(scope.collegeId, studentId),
      prisma.enrolment.findMany({
        where: {
          collegeId: scope.collegeId,
          batchId: scope.batchId,
          termId: scope.term.id,
          status: 'ACTIVE',
        },
        select: { studentId: true },
        distinct: ['studentId'],
      }),
    ])
    const myGpa = computeGpa(myGrades)
    if (myGpa === null) return { gpa: null, rank: null, rankTotal: 0 }
    const batchStudentIds = batchRows.map((e) => e.studentId)

    const allGrades = await prisma.grade.findMany({
      where: {
        collegeId: scope.collegeId,
        released: true,
        deletedAt: null,
        submission: { studentId: { in: batchStudentIds }, deletedAt: null },
      },
      select: {
        gradeLetter: true,
        marks: true,
        totalMarks: true,
        submission: {
          select: {
            studentId: true,
            assignment: { select: { subject: { select: { credits: true } } } },
          },
        },
      },
    })
    const byStudent = new Map<string, GradeInput[]>()
    for (const g of allGrades) {
      const list = byStudent.get(g.submission.studentId) ?? []
      list.push({
        gradeLetter: g.gradeLetter,
        marks: g.marks === null ? null : Number(g.marks),
        totalMarks: g.totalMarks === null ? null : Number(g.totalMarks),
        credits: g.submission.assignment.subject.credits,
      })
      byStudent.set(g.submission.studentId, list)
    }
    let rankTotal = 0
    let higher = 0
    for (const grades of byStudent.values()) {
      const gpa = computeGpa(grades)
      if (gpa === null) continue
      rankTotal += 1
      if (gpa > myGpa) higher += 1
    }
    return { gpa: myGpa, rank: higher + 1, rankTotal }
  },
)

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export type DashboardData = {
  firstName: string
  overall: { pct: number; attended: number; total: number }
  gpa: number | null
  rank: number | null
  rankTotal: number
  pendingCount: number
  overdueCount: number
  nextExam: {
    subject: string
    date: string
    time: string
    room: string | null
    daysAway: number
  } | null
  upcomingAssignments: {
    id: string
    title: string
    subject: string
    dueDate: string
    overdue: boolean
  }[]
  subjectAttendance: {
    code: string
    name: string
    faculty: string | null
    pct: number
    attended: number
    total: number
  }[]
  weeklyAttendance: { label: string; attendance: number }[]
  announcements: {
    id: string
    title: string
    body: string
    category: string
    pinned: boolean
    postedAt: string
  }[]
  threshold: number
}

export async function getDashboardData(
  ctx: AuthContext,
  scope: StudentScope,
): Promise<DashboardData> {
  const now = new Date()
  const studentId = ctx.user.id

  // Perf pass: attendance, GPA/rank, assignments, exam slots and
  // announcements are independent reads — one parallel wave instead
  // of five sequential round-trips to Neon (US East) per load.
  const [records, gpaRank, assignments, examSlots, announcements] = await Promise.all([
    attendanceRecordsForStudent(scope, studentId, {
      status: true,
      session: { select: { heldAt: true, subjectId: true } },
    }),
    gpaAndRank(scope, studentId),
    prisma.assignment.findMany({
      where: assignmentBaseWhere(scope),
      select: {
        id: true,
        title: true,
        dueDate: true,
        subject: { select: { name: true } },
        submissions: {
          where: { studentId, deletedAt: null },
          select: {
            id: true,
            // A soft-deleted grade is not a released grade: match the
            // SQL definition in assignmentStatusWhere('graded').
            grade: { select: { released: true }, where: { deletedAt: null } },
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.timetableSlot.findMany({
      where: {
        ...studentSlotWhere(scope),
        isExam: true,
      },
      select: {
        dayOfWeek: true,
        startTime: true,
        room: true,
        subject: { select: { name: true } },
        title: true,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    }),
    getAnnouncementsForStudent(ctx, scope, 4),
  ])
  const { gpa, rank, rankTotal } = gpaRank
  const overallCounts = countAttendance(records.map((r) => r.status as AttendanceStatusValue))
  const overall = { ...overallCounts, pct: pct(overallCounts.attended, overallCounts.total) }

  const perSubject = scope.subjects.map((s) => {
    const rows = records.filter((r) => r.session.subjectId === s.id)
    const c = countAttendance(rows.map((r) => r.status as AttendanceStatusValue))
    return {
      code: s.code,
      name: s.name,
      faculty: s.facultyName,
      pct: pct(c.attended, c.total),
      attended: c.attended,
      total: c.total,
    }
  })

  const withStatus = assignments.map((a) => ({
    ...a,
    derived: assignmentStatusOf(a.submissions[0], a.dueDate, now),
  }))
  // "Pending" on the dashboard means every unsubmitted assignment,
  // overdue included — otherwise the card could read 0 pending
  // next to a red "6 overdue" pill. Overdue is the subset.
  const open = withStatus.filter((a) => a.derived === 'pending' || a.derived === 'overdue')
  const overdue = withStatus.filter((a) => a.derived === 'overdue')

  // Next exam: the next occurrence (from today) of an exam slot's
  // weekday. Exam slots carry a weekday + time, not a date — the
  // occurrence is computed, never invented from mock data.
  let nextExam: DashboardData['nextExam'] = null
  for (const slot of examSlots) {
    // dayOfWeek 0 = Monday; JS getDay() 0 = Sunday.
    const targetJsDay = (slot.dayOfWeek + 1) % 7
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    const add = (targetJsDay - d.getDay() + 7) % 7
    const [h, m] = slot.startTime.split(':').map(Number)
    const at = new Date(d)
    at.setDate(d.getDate() + add)
    at.setHours(h, m, 0, 0)
    if (at < now) at.setDate(at.getDate() + 7)
    // Calendar-day difference (time-of-day stripped): an exam later
    // today is 0 days away, tomorrow's is 1 — Math.ceil on a
    // millisecond difference would call today's exam 1 day away.
    const examDay = new Date(at)
    examDay.setHours(0, 0, 0, 0)
    const daysAway = Math.round((+examDay - +d) / 86400000)
    if (!nextExam || daysAway < nextExam.daysAway) {
      nextExam = {
        subject: slot.subject?.name ?? slot.title ?? 'Exam',
        date: at.toISOString(),
        time: slot.startTime,
        room: slot.room,
        daysAway,
      }
    }
  }

  const weeklyAttendance = weeklySeries(
    records.map((r) => ({ heldAt: r.session.heldAt, status: r.status as AttendanceStatusValue })),
  )

  return {
    firstName: ctx.user.name.split(' ')[0] ?? ctx.user.name,
    overall,
    gpa,
    rank,
    rankTotal,
    pendingCount: open.length,
    overdueCount: overdue.length,
    nextExam,
    upcomingAssignments: open.slice(0, 3).map((a) => ({
      id: a.id,
      title: a.title,
      subject: a.subject.name,
      dueDate: a.dueDate.toISOString(),
      overdue: a.derived === 'overdue',
    })),
    subjectAttendance: perSubject.slice(0, 5),
    weeklyAttendance,
    announcements,
    threshold: scope.attendanceThreshold,
  }
}

// ---------------------------------------------------------------------------
// Attendance
// ---------------------------------------------------------------------------

export type AttendanceData = {
  threshold: number
  overall: { pct: number; attended: number; total: number }
  best: { name: string; pct: number } | null
  atRiskCount: number
  atRisk: { code: string; name: string; pct: number; attended: number; total: number }[]
  streakDays: number
  lecturesToRecover: number
  subjects: {
    code: string
    name: string
    faculty: string | null
    pct: number
    attended: number
    total: number
    history: number[]
  }[]
  history: { date: string; subject: string; faculty: string; status: string }[]
}

export async function getAttendanceData(
  ctx: AuthContext,
  scope: StudentScope,
): Promise<AttendanceData> {
  const records = await attendanceRecordsForStudent(
    scope,
    ctx.user.id,
    {
      status: true,
      session: {
        select: {
          heldAt: true,
          subjectId: true,
          subject: { select: { code: true, name: true } },
          markedBy: { select: { name: true } },
        },
      },
    },
    { session: { heldAt: 'desc' } },
  )

  const overallCounts = countAttendance(records.map((r) => r.status as AttendanceStatusValue))
  const overall = { ...overallCounts, pct: pct(overallCounts.attended, overallCounts.total) }
  const termStart = new Date(scope.term.startDate)

  const subjects = scope.subjects.map((s) => {
    const rows = records.filter((r) => r.session.subjectId === s.id)
    const c = countAttendance(rows.map((r) => r.status as AttendanceStatusValue))
    return {
      code: s.code,
      name: s.name,
      faculty: s.facultyName,
      pct: pct(c.attended, c.total),
      attended: c.attended,
      total: c.total,
      history: fortnightlySeries(
        rows.map((r) => ({ heldAt: r.session.heldAt, status: r.status as AttendanceStatusValue })),
        termStart,
      ),
    }
  })
  const withSessions = subjects.filter((s) => s.total > 0)
  const best =
    withSessions.length > 0 ? withSessions.reduce((a, b) => (b.pct > a.pct ? b : a)) : null
  const atRisk = subjects.filter((s) => s.total > 0 && s.pct < scope.attendanceThreshold)
  const recover = Math.max(
    0,
    ...atRisk.map((s) => lecturesToRecover(s.attended, s.total, scope.attendanceThreshold)),
  )

  const statusLabel: Record<string, string> = {
    PRESENT: 'present',
    ABSENT: 'absent',
    LATE: 'late',
    EXCUSED: 'excused',
  }
  const history = records.slice(0, 7).map((r) => ({
    date: r.session.heldAt.toISOString(),
    subject: r.session.subject.name,
    faculty: r.session.markedBy?.name ?? '',
    status: statusLabel[r.status] ?? r.status.toLowerCase(),
  }))

  return {
    threshold: scope.attendanceThreshold,
    overall,
    best: best ? { name: best.name, pct: best.pct } : null,
    atRiskCount: atRisk.length,
    atRisk: atRisk.map((s) => ({
      code: s.code,
      name: s.name,
      pct: s.pct,
      attended: s.attended,
      total: s.total,
    })),
    streakDays: streakDays(
      records.map((r) => ({ heldAt: r.session.heldAt, status: r.status as AttendanceStatusValue })),
    ),
    lecturesToRecover: recover,
    subjects,
    history,
  }
}

// ---------------------------------------------------------------------------
// Assignments
// ---------------------------------------------------------------------------

export type AssignmentStatusView = 'pending' | 'submitted' | 'graded' | 'overdue'

export type AssignmentListItem = {
  id: string
  title: string
  subject: string
  subjectId: string
  description: string | null
  /** Free-text rubric (F2) — shown to students with the assignment. */
  rubric: string | null
  dueDate: string
  totalMarks: number | null
  allowLate: boolean
  resubmissionAllowed: boolean
  status: AssignmentStatusView
  /** The assignment itself is CLOSED: it shows its derived status in
   * the list, but the server rejects new submissions to it. */
  isClosed: boolean
  grade: {
    letter: string | null
    feedback: string | null
    marks: number | null
    totalMarks: number | null
  } | null
  /** Files the faculty attached to the assignment (F2) — downloadable
   * from the detail dialog. Only ever listed on published assignments
   * the student is enrolled in, like everything else here. */
  files: { id: string; fileName: string; sizeBytes: number }[]
  submittedAt: string | null
  isLate: boolean
  /** The server would accept a first submission for this item right
   * now (not CLOSED; pending, or overdue with late allowed). */
  canSubmit: boolean
  /** The server would accept a resubmission for this item right now:
   * submitted, resubmission allowed, and not past the deadline unless
   * late submissions are allowed. The derived status 'submitted' says
   * nothing about lateness, so this is computed here, not in the view. */
  canResubmit: boolean
  /** A submission made right now would be stored as late: past the
   * deadline (grace-aware, same test as the server) and late
   * submissions allowed. Inside the grace window this is false — the
   * server still counts the submission as on time. */
  willBeLate: boolean
}

export type AssignmentFilter = {
  q?: string
  status?: AssignmentStatusView
  subjectId?: string
  page: number
}

export async function getAssignmentsData(
  ctx: AuthContext,
  scope: StudentScope,
  filter: AssignmentFilter,
): Promise<{
  items: AssignmentListItem[]
  total: number
  totalPages: number
  page: number
  submittable: {
    id: string
    title: string
    dueDate: string
    resubmissionAllowed: boolean
    willBeLate: boolean
  }[]
}> {
  const pageSize = 10
  const page = filter.page
  const now = new Date()

  // Defence-in-depth: the pages validate subjectId against the
  // enrolment first, but the DAL never serves another subject's
  // assignments on an unvalidated id — an unknown subject yields an
  // empty list, never a widened one.
  if (filter.subjectId && !scope.subjectIds.includes(filter.subjectId)) {
    return { items: [], total: 0, totalPages: 1, page: 1, submittable: [] }
  }

  // Status is a derived value, but it is pushed into SQL (see
  // assignmentStatusWhere) so both filtering and paging happen in the
  // database — the page never fetches the whole term to slice it.
  const searchClause: Prisma.AssignmentWhereInput | null = filter.q
    ? {
        OR: [
          { title: { contains: filter.q, mode: 'insensitive' } },
          { subject: { name: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }
    : null
  const andClauses: Prisma.AssignmentWhereInput[] = [
    ...(searchClause ? [searchClause] : []),
    ...(filter.status ? [assignmentStatusWhere(filter.status, ctx.user.id, now)] : []),
  ]
  const where: Prisma.AssignmentWhereInput = {
    ...assignmentBaseWhere(scope),
    ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
    ...(andClauses.length > 0 ? { AND: andClauses } : {}),
  }
  // The submit picker is scoped by search/subject like the list, but
  // never by the status filter — it must offer pending work even while
  // the list shows graded items.
  const submittableWhere: Prisma.AssignmentWhereInput = {
    ...assignmentBaseWhere(scope),
    ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
    ...(searchClause ? { AND: [searchClause] } : {}),
  }
  const rowSelect = {
    id: true,
    title: true,
    description: true,
    rubric: true,
    dueDate: true,
    totalMarks: true,
    allowLate: true,
    resubmissionAllowed: true,
    status: true,
    subject: { select: { id: true, name: true } },
    submissions: {
      where: { studentId: ctx.user.id, deletedAt: null },
      select: {
        submittedAt: true,
        isLate: true,
        // A soft-deleted grade is not a released grade: match the
        // SQL definition in assignmentStatusWhere('graded').
        grade: {
          select: {
            gradeLetter: true,
            feedback: true,
            released: true,
            marks: true,
            totalMarks: true,
          },
          where: { deletedAt: null },
        },
      },
    },
  } as const

  // Clamp the page BEFORE skipping: ?page=999 must render the last
  // page, not an empty list that claims to be it. The settings fetch
  // is independent of the count, so it runs in the same batch.
  const [total, settings] = await Promise.all([
    prisma.assignment.count({ where }),
    getCollegeSettings(scope.collegeId),
  ])
  const { totalPages, safePage, skip, take } = paginate(total, page, pageSize)
  const [rows, submittableRows, attachmentRows] = await prisma.$transaction([
    prisma.assignment.findMany({
      where,
      select: rowSelect,
      orderBy: { dueDate: 'asc' },
      skip,
      take,
    }),
    prisma.assignment.findMany({
      where: submittableWhere,
      select: rowSelect,
      orderBy: { dueDate: 'asc' },
      // The picker only ever shows a handful of items: cap the fetch
      // so the page never pulls the whole term for it.
      take: 100,
    }),
    // Attached files (F2) for the student's subjects, grouped by
    // assignment below. The storage-key prefix is the linkage (see
    // StorageKind in files/storage.ts). The subject filter is only a
    // coarse pre-filter — the real gate is the grouping: a file
    // surfaces only on an assignment in this student's (exact-pair
    // scoped) list, so another section's attachments never appear.
    prisma.file.findMany({
      where: {
        collegeId: scope.collegeId,
        deletedAt: null,
        subjectId: { in: scope.subjectIds },
        storageKey: { startsWith: `college-${scope.collegeId}/assignments/` },
      },
      select: { id: true, fileName: true, sizeBytes: true, storageKey: true },
    }),
  ])
  const filesByAssignment = new Map<string, { id: string; fileName: string; sizeBytes: number }[]>()
  for (const f of attachmentRows) {
    const assignmentId = assignmentIdFromStorageKey(f.storageKey)
    if (!assignmentId) continue
    const list = filesByAssignment.get(assignmentId) ?? []
    list.push({ id: f.id, fileName: f.fileName, sizeBytes: f.sizeBytes })
    filesByAssignment.set(assignmentId, list)
  }

  // The server's deadline rule (see submitAssignment) applies the
  // college's late-grace window to every submission, resubmissions
  // included — so the picker and the card buttons must use the same
  // grace-aware "past due" test, or they offer an action the server
  // refuses. The settings were fetched with the count above, once for
  // both toItem and the filter.
  const graceMs = lateGraceMs(settings)
  const isPastDue = (dueDate: Date) => now > new Date(dueDate.getTime() + graceMs)

  const toItem = (a: (typeof rows)[number]): AssignmentListItem => {
    const sub = a.submissions[0]
    const grade = sub?.grade
    const status = assignmentStatusOf(sub, a.dueDate, now)
    const pastDue = isPastDue(a.dueDate)
    // The derived status uses a plain dueDate test, but the server
    // accepts submissions inside the grace window even when the status
    // says 'overdue' — so an overdue item without late allowed is
    // still submittable while the grace window is open.
    const canSubmit =
      a.status !== 'CLOSED' &&
      (status === 'pending' || (status === 'overdue' && (a.allowLate || !pastDue)))
    const canResubmit =
      a.status !== 'CLOSED' &&
      status === 'submitted' &&
      a.resubmissionAllowed &&
      !(pastDue && !a.allowLate)
    return {
      id: a.id,
      title: a.title,
      subject: a.subject.name,
      subjectId: a.subject.id,
      description: a.description,
      rubric: a.rubric,
      dueDate: a.dueDate.toISOString(),
      totalMarks: a.totalMarks === null ? null : Number(a.totalMarks),
      allowLate: a.allowLate,
      resubmissionAllowed: a.resubmissionAllowed,
      status,
      isClosed: a.status === 'CLOSED',
      grade: grade?.released
        ? {
            letter: grade.gradeLetter,
            feedback: grade.feedback,
            marks: grade.marks === null || grade.marks === undefined ? null : Number(grade.marks),
            totalMarks:
              grade.totalMarks === null || grade.totalMarks === undefined
                ? null
                : Number(grade.totalMarks),
          }
        : null,
      files: filesByAssignment.get(a.id) ?? [],
      submittedAt: sub ? sub.submittedAt.toISOString() : null,
      isLate: sub?.isLate ?? false,
      canSubmit,
      canResubmit,
      willBeLate: (canSubmit || canResubmit) && pastDue && a.allowLate,
    }
  }

  // What the submit dialog may offer: anything the server would
  // accept — pending work, overdue work when late submissions are
  // allowed (or while the grace window is still open), and
  // resubmittable work (submitted, resubmission allowed,
  // not graded-released, and not past the deadline unless late
  // submissions are allowed). CLOSED assignments and overdue work that
  // does not allow late submissions are never offered: the server
  // rejects them, so listing them would open a dead dialog. Note the
  // derived status 'submitted' says nothing about lateness, so the
  // resubmit case needs its own past-due test (with the same grace
  // window the server applies) — a submitted, resubmission-allowed
  // assignment past its deadline with late submissions off is NOT
  // submittable.
  const submittable = submittableRows.map(toItem).filter((i) => i.canSubmit || i.canResubmit)

  return {
    items: rows.map(toItem),
    total,
    totalPages,
    page: safePage,
    submittable: submittable.map((i) => ({
      id: i.id,
      title: i.title,
      dueDate: i.dueDate,
      resubmissionAllowed: i.resubmissionAllowed,
      willBeLate: i.willBeLate,
    })),
  }
}

/**
 * Whole-term status counts for the assignments stat cards. Deliberately
 * unfiltered by search/subject: the cards describe the term, not the
 * current filter.
 */
export async function getAssignmentCounts(
  ctx: AuthContext,
  scope: StudentScope,
): Promise<{ pending: number; submitted: number; graded: number; overdue: number }> {
  const now = new Date()
  const rows = await prisma.assignment.findMany({
    where: assignmentBaseWhere(scope),
    select: {
      dueDate: true,
      submissions: {
        where: { studentId: ctx.user.id, deletedAt: null },
        // A soft-deleted grade is not a released grade: match the
        // SQL definition in assignmentStatusWhere('graded').
        select: { grade: { select: { released: true }, where: { deletedAt: null } } },
      },
    },
  })
  const counts = { pending: 0, submitted: 0, graded: 0, overdue: 0 }
  for (const a of rows) {
    counts[assignmentStatusOf(a.submissions[0], a.dueDate, now)] += 1
  }
  return counts
}

// ---------------------------------------------------------------------------
// Timetable
// ---------------------------------------------------------------------------

export type TimetableSlotView = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  subject: string | null
  faculty: string | null
  room: string | null
  type: string
  isExam: boolean
  title: string | null
}

export type TimetableData = {
  term: { name: string; startDate: string; endDate: string }
  slots: TimetableSlotView[]
  exams: TimetableSlotView[]
  holidays: { date: string; name: string }[]
}

export async function getTimetableData(
  ctx: AuthContext,
  scope: StudentScope,
): Promise<TimetableData> {
  const [slots, settings] = await Promise.all([
    prisma.timetableSlot.findMany({
      // Exact enrolment pairs + published only (A3): a student in
      // (CSC601, A) + (CSC602, B) used to see CSC601/B slots, because
      // the filter was sectionId alone. Unpublished slots are
      // cancelled lectures and never reach students.
      where: studentSlotWhere(scope),
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        type: true,
        isExam: true,
        title: true,
        subject: { select: { name: true } },
        faculty: { select: { name: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    }),
    getCollegeSettings(scope.collegeId),
  ])
  const mapped: TimetableSlotView[] = slots.map((s) => ({
    id: s.id,
    dayOfWeek: s.dayOfWeek,
    startTime: s.startTime,
    endTime: s.endTime,
    subject: s.subject?.name ?? null,
    faculty: s.faculty?.name ?? null,
    room: s.room,
    type: s.type,
    isExam: s.isExam,
    title: s.title,
  }))
  return {
    term: {
      name: scope.term.name,
      startDate: scope.term.startDate,
      endDate: scope.term.endDate,
    },
    slots: mapped,
    exams: mapped.filter((s) => s.isExam),
    holidays: settings.holidays
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((h) => ({ date: h.date, name: h.name })),
  }
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export type NoteListItem = {
  id: string
  title: string
  subject: string
  subjectId: string | null
  sizeLabel: string
  uploadedBy: string
  uploadedAt: string
  pages: number | null
  type: string
  fileId: string | null
  /** Virus-scan status of the attached file (T3). */
  scanStatus: 'UNSCANNED' | 'PENDING' | 'CLEAN' | 'INFECTED'
  isOwn: boolean
  visibility: string
}

export type NotesFilter = {
  q?: string
  subjectId?: string
  sort?: 'recent' | 'name' | 'size'
  page: number
}

export async function getNotesData(
  ctx: AuthContext,
  scope: StudentScope,
  filter: NotesFilter,
): Promise<{
  items: NoteListItem[]
  total: number
  totalPages: number
  page: number
  ownCount: number
  weekCount: number
}> {
  const pageSize = 12
  const page = filter.page

  // Defence-in-depth, as in getAssignmentsData: an unvalidated subject
  // id yields an empty list, never a widened one.
  if (filter.subjectId && !scope.subjectIds.includes(filter.subjectId)) {
    return { items: [], total: 0, totalPages: 1, page: 1, ownCount: 0, weekCount: 0 }
  }

  const where: Prisma.NoteWhereInput = {
    collegeId: scope.collegeId,
    deletedAt: null,
    OR: [
      { visibility: 'COLLEGE' as const },
      { visibility: 'SUBJECT' as const, subjectId: { in: scope.subjectIds } },
      // SECTION notes need the exact (subject, section) pair the
      // student is enrolled in — section alone would list another
      // section's note for a subject they take (a student in
      // (CSC601, A) + (CSC602, B) must not see CSC601/B). The
      // download route already enforced the pair (F2 fix); the
      // listing leaked it until now (fixed in F3).
      {
        visibility: 'SECTION' as const,
        OR: scope.enrolmentPairs.map((p) => ({
          subjectId: p.subjectId,
          file: { sectionId: p.sectionId },
        })),
      },
      { visibility: 'PRIVATE' as const, uploadedById: ctx.user.id },
    ],
    ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
    ...(filter.q ? { title: { contains: filter.q, mode: 'insensitive' } } : {}),
  }
  const orderBy =
    filter.sort === 'name'
      ? { title: 'asc' as const }
      : filter.sort === 'size'
        ? { file: { sizeBytes: 'desc' as const } }
        : { createdAt: 'desc' as const }

  // Clamp the page BEFORE skipping: the count has to be known first,
  // so it runs before the page query (not inside the same batch).
  const total = await prisma.note.count({ where })
  const { totalPages, safePage, skip, take } = paginate(total, page, pageSize)
  const [rows, ownCount, weekCount] = await prisma.$transaction([
    prisma.note.findMany({
      where,
      select: {
        id: true,
        title: true,
        type: true,
        pages: true,
        visibility: true,
        createdAt: true,
        subjectId: true,
        subject: { select: { name: true } },
        uploadedBy: { select: { name: true } },
        uploadedById: true,
        file: { select: { id: true, sizeBytes: true, scanStatus: true } },
      },
      orderBy,
      skip,
      take,
    }),
    prisma.note.count({ where: { ...where, uploadedById: ctx.user.id } }),
    prisma.note.count({
      where: { ...where, createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
    }),
  ])
  return {
    items: rows.map((n) => ({
      id: n.id,
      title: n.title,
      subject: n.subject?.name ?? 'General',
      subjectId: n.subjectId,
      sizeLabel: n.file ? formatBytes(n.file.sizeBytes) : '—',
      uploadedBy: n.uploadedBy?.name ?? 'Unknown',
      uploadedAt: n.createdAt.toISOString(),
      pages: n.pages,
      type: n.type,
      fileId: n.file?.id ?? null,
      scanStatus: n.file?.scanStatus ?? 'UNSCANNED',
      isOwn: n.uploadedById === ctx.user.id,
      visibility: n.visibility,
    })),
    total,
    totalPages,
    page: safePage,
    ownCount,
    weekCount,
  }
}

// ---------------------------------------------------------------------------
// Complaints
// ---------------------------------------------------------------------------

export type ComplaintListItem = {
  id: string
  number: string
  subject: string
  category: string
  status: string
  priority: string
  raisedAt: string
  replyCount: number
  assignee: string | null
}

export type ComplaintHistoryItem = {
  action: string
  fromStatus: string | null
  toStatus: string | null
  actor: string
  note: string | null
  at: string
}

export type ComplaintReplyItem = {
  id: string
  author: string
  body: string
  at: string
  isOwn: boolean
  isInternal: boolean
}

export type ComplaintDetail = ComplaintListItem & {
  description: string
  history: ComplaintHistoryItem[]
  replies: ComplaintReplyItem[]
}

export async function getComplaintsData(
  ctx: AuthContext,
  scope: StudentScope,
): Promise<{
  items: ComplaintDetail[]
  avgResponseHours: number | null
  /** Categories the college currently accepts filings under (A4):
   * the file form only offers these; the server action enforces it. */
  enabledCategories: ComplaintCategory[]
}> {
  const settings = await getCollegeSettings(scope.collegeId)
  const rows = await prisma.complaint.findMany({
    where: { collegeId: scope.collegeId, raisedById: ctx.user.id, deletedAt: null },
    select: {
      id: true,
      complaintNumber: true,
      subject: true,
      description: true,
      category: true,
      status: true,
      priority: true,
      createdAt: true,
      assignedTo: { select: { name: true } },
      history: {
        // Internal notes are staff-only (spec A4): the REPLY_ADDED
        // row written for an internal note ("Internal note added")
        // would otherwise reach the student thread and leak the
        // note's existence, author and timing — the reply body is
        // already hidden, but the marker is not. It is filtered
        // here, in the query, so it never leaves the server.
        // Escalation notes ("Escalated: ...") and priority-change
        // notes ("Priority changed to ...") stay visible: they carry
        // no staff-only content — status and priority are already
        // student-visible — and hiding them would strip useful
        // timeline context (A4 fix round, coordinator decision).
        where: { NOT: { action: 'REPLY_ADDED', note: 'Internal note added' } },
        select: {
          action: true,
          fromStatus: true,
          toStatus: true,
          note: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
      replies: {
        where: { isInternal: false, deletedAt: null },
        select: {
          id: true,
          body: true,
          createdAt: true,
          isInternal: true,
          authorId: true,
          author: { select: { name: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { createdAt: 'desc' },
  })

  // Average first response: the first visible (non-internal) reply by
  // someone other than the raiser, written after the complaint was
  // raised. Complaints with no such reply are not counted. The replies
  // are already selected above (non-internal, oldest first), so the
  // first-reply map is derived from those rows — no second query.
  const responseTimes: number[] = []
  for (const c of rows) {
    const first = c.replies.find((r) => r.authorId !== ctx.user.id && r.createdAt > c.createdAt)
    if (first) responseTimes.push((+first.createdAt - +c.createdAt) / 3600000)
  }
  const avgResponseHours =
    responseTimes.length > 0
      ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
      : null

  return {
    items: rows.map((c) => ({
      id: c.id,
      number: c.complaintNumber,
      subject: c.subject,
      description: c.description,
      category: c.category,
      status: c.status,
      priority: c.priority,
      raisedAt: c.createdAt.toISOString(),
      replyCount: c.replies.length,
      assignee: c.assignedTo?.name ?? null,
      history: c.history.map((h) => ({
        action: h.action,
        fromStatus: h.fromStatus,
        toStatus: h.toStatus,
        actor: h.actor?.name ?? 'System',
        note: h.note,
        at: h.createdAt.toISOString(),
      })),
      replies: c.replies.map((r) => ({
        id: r.id,
        author: r.author?.name ?? 'Unknown',
        body: r.body,
        at: r.createdAt.toISOString(),
        isOwn: r.authorId === ctx.user.id,
        isInternal: r.isInternal,
      })),
    })),
    avgResponseHours,
    enabledCategories: settings.complaintCategoriesEnabled,
  }
}

// ---------------------------------------------------------------------------
// Notifications + announcements
// ---------------------------------------------------------------------------

export type NotificationListItem = {
  id: string
  title: string
  body: string
  type: string
  isRead: boolean
  createdAt: string
}

export type NotificationsFilter = { type?: NotificationType; page: number }

export async function getNotificationsData(
  ctx: AuthContext,
  filter: NotificationsFilter,
): Promise<{
  items: NotificationListItem[]
  total: number
  unreadCount: number
  totalPages: number
  page: number
}> {
  const pageSize = 20
  const page = filter.page
  const where = {
    collegeId: ctx.collegeId ?? '',
    userId: ctx.user.id,
    ...(filter.type ? { type: filter.type } : {}),
  }
  // Clamp the page BEFORE skipping — see getNotesData.
  const total = await prisma.notification.count({ where })
  const { totalPages, safePage, skip, take } = paginate(total, page, pageSize)
  const [rows, unreadCount] = await prisma.$transaction([
    prisma.notification.findMany({
      where,
      select: { id: true, title: true, body: true, type: true, isRead: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      skip,
      take,
    }),
    prisma.notification.count({
      where: { collegeId: ctx.collegeId ?? '', userId: ctx.user.id, isRead: false },
    }),
  ])
  return {
    items: rows.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      type: n.type,
      isRead: n.isRead,
      createdAt: n.createdAt.toISOString(),
    })),
    total,
    unreadCount,
    totalPages,
    page: safePage,
  }
}

export type AnnouncementItem = {
  id: string
  title: string
  body: string
  category: string
  pinned: boolean
  postedAt: string
}

export async function getAnnouncementsForStudent(
  ctx: AuthContext,
  scope: StudentScope,
  limit = 5,
): Promise<AnnouncementItem[]> {
  const rows = await prisma.announcement.findMany({
    where: {
      collegeId: scope.collegeId,
      deletedAt: null,
      OR: [
        { targetScope: 'COLLEGE' },
        { targetScope: 'DEPARTMENT', targetId: scope.departmentId },
        { targetScope: 'SECTION', targetId: { in: scope.sectionIds } },
        { targetScope: 'SUBJECT', targetId: { in: scope.subjectIds } },
      ],
    },
    select: { id: true, title: true, body: true, category: true, pinned: true, createdAt: true },
    orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
    take: limit,
  })
  return rows.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    category: a.category,
    pinned: a.pinned,
    postedAt: a.createdAt.toISOString(),
  }))
}

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------

export type ProfileData = {
  user: {
    name: string
    email: string
    phone: string | null
    address: string | null
    rollNumber: string | null
    avatarUrl: string | null
    createdAt: string
    emailVerified: boolean
  }
  enrolment: {
    department: string
    batch: string
    section: string
    termName: string
    semester: number | null
  }
  gpa: number | null
  rank: number | null
  rankTotal: number
  overallAttendance: { pct: number; attended: number; total: number }
  subjects: { code: string; name: string; pct: number }[]
  editableFields: ('phone' | 'photo')[]
}

export async function getProfileData(ctx: AuthContext, scope: StudentScope): Promise<ProfileData> {
  const user = await prisma.user.findUnique({
    where: { id: ctx.user.id },
    select: {
      name: true,
      email: true,
      phone: true,
      address: true,
      rollNumber: true,
      avatarUrl: true,
      createdAt: true,
      emailVerified: true,
    },
  })
  if (!user) throw new Error('Signed-in user not found.')

  const [settings, { gpa, rank, rankTotal }] = await Promise.all([
    getCollegeSettings(scope.collegeId),
    gpaAndRank(scope, ctx.user.id),
  ])

  const records = await attendanceRecordsForStudent(scope, ctx.user.id, {
    status: true,
    session: { select: { subjectId: true } },
  })
  const overallCounts = countAttendance(records.map((r) => r.status as AttendanceStatusValue))
  const overallAttendance = {
    ...overallCounts,
    pct: pct(overallCounts.attended, overallCounts.total),
  }
  const subjects = scope.subjects.map((s) => {
    const rows = records.filter((r) => r.session.subjectId === s.id)
    const c = countAttendance(rows.map((r) => r.status as AttendanceStatusValue))
    return { code: s.code, name: s.name, pct: pct(c.attended, c.total) }
  })

  const semesterMatch = /semester\s*(\d+)/i.exec(scope.term.name)
  return {
    user: {
      name: user.name,
      email: user.email,
      phone: user.phone,
      address: user.address,
      rollNumber: user.rollNumber,
      avatarUrl: user.avatarUrl,
      createdAt: user.createdAt.toISOString(),
      emailVerified: user.emailVerified,
    },
    enrolment: {
      department: scope.department.name,
      batch: scope.batch.name,
      section: scope.section.name,
      termName: scope.term.name,
      semester: semesterMatch ? Number.parseInt(semesterMatch[1], 10) : null,
    },
    gpa,
    rank,
    rankTotal,
    overallAttendance,
    subjects,
    editableFields: settings.studentEditableFields,
  }
}

// ---------------------------------------------------------------------------
// Shell (sidebar / topbar) — real badges, no mock data.
// ---------------------------------------------------------------------------

export type ShellData = {
  name: string
  initials: string
  email: string
  cardLine1: string
  cardLine2: string
  rank: number | null
  pendingAssignments: number
  unreadNotifications: number
  /** Today's lectures in the caller's own classes that are not yet
   * marked — the badge on the faculty Attendance nav item. */
  lecturesToMark: number
  isStudent: boolean
  isFaculty: boolean
  /** College admin — the sidebar shows the admin nav. */
  isAdmin: boolean
  /** Head of department — the sidebar shows the faculty nav plus
   * the read-only Users, Structure, Timetable and Settings items.
   * Only meaningful together with isFaculty: a student who also
   * holds HOD keeps the student nav, since the student branch runs
   * first in getShellData. */
  isHod: boolean
  /** The college's name for the sidebar brand block (A5 — the name
   * comes from the College row, not the product name), or null for a
   * college-less viewer (super-admin), who keeps "College Companion". */
  collegeName: string | null
  /** The logo route URL when the college has a logo, else null — the
   * sidebar shows the logo image when set, the graduation-cap icon
   * otherwise (A5). Always the /api/college/logo route, never the
   * raw storage key: the route mints a fresh signed URL per load. */
  collegeLogoUrl: string | null
  /** The college's primary colour (A5), applied as a CSS variable
   * on the app shell by the layout; null means the theme default. */
  primaryColor: string | null
  /** Tenant product name (E3 white-labelling); "College Companion"
   * unless the college renamed it in branding settings. */
  productName: string
  /** Tenant support inbox for the shell footer; platform default
   * when the college has not set one. */
  supportEmail: string
  /** "Powered by College Companion" footer visibility (E3): Pro
   * colleges may hide it; everyone else always sees it. */
  showPoweredBy: boolean
  /** Platform super-admin (no college): the sidebar shows the
   * platform nav instead of the student/faculty nav. Never true for
   * an impersonated session — its identity is the target user's. */
  isPlatform: boolean
}

/** Human label for a role — the shell card shows this, never the raw enum. */
const ROLE_LABELS: Record<Role, string> = {
  STUDENT: 'Student',
  FACULTY: 'Faculty',
  HOD: 'Head of Department',
  COLLEGE_ADMIN: 'College Admin',
  SUPER_ADMIN: 'Platform Admin',
}

export async function getShellData(ctx: AuthContext): Promise<ShellData> {
  const initials = initialsOf(ctx.user.name)
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  const isHod = ctx.roles.includes('HOD')

  // College branding for the sidebar (A5): name, logo presence and
  // primary colour come from the College row, loaded once here — the
  // layout and sidebar both read them off ShellData.
  // Perf pass: college row, subscription, unread count and student
  // scope are independent — one parallel wave. The shell blocks the
  // loading skeleton, so its latency is the perceived page load.
  // White-labelling (E3) subscription read stays fail-soft: a
  // billing hiccup shows the footer, never breaks the shell.
  const [college, subscription, unreadNotifications, scope] = await Promise.all([
    ctx.collegeId
      ? prisma.college.findUnique({
          where: { id: ctx.collegeId },
          select: { name: true, logoUrl: true, primaryColor: true, settings: true },
        })
      : Promise.resolve(null),
    ctx.collegeId ? getSubscriptionState(ctx.collegeId).catch(() => null) : Promise.resolve(null),
    ctx.collegeId
      ? prisma.notification.count({
          where: { collegeId: ctx.collegeId, userId: ctx.user.id, isRead: false },
        })
      : Promise.resolve(0),
    getStudentScope(ctx),
  ])
  const collegeName = college?.name ?? null
  const collegeLogoUrl = college?.logoUrl ? '/api/college/logo' : null
  const primaryColor = college?.primaryColor ?? null
  const branding = parseCollegeSettings(college?.settings).branding
  const brandingShell = {
    productName: productNameOf(branding),
    supportEmail: branding.supportEmail ?? platformSupportEmail(),
    showPoweredBy: poweredByVisible(subscription, branding),
  }
  if (scope) {
    const now = new Date()
    const [studentRow, pendingAssignments, gpaRank] = await Promise.all([
      prisma.user.findUnique({ where: { id: ctx.user.id }, select: { rollNumber: true } }),
      // Same pending definition as the dashboard and the assignments
      // list (see assignmentStatusOf): no live submission, due date
      // not passed — so the nav badge always agrees with the page.
      prisma.assignment.count({
        where: {
          ...assignmentBaseWhere(scope),
          AND: [assignmentStatusWhere('pending', ctx.user.id, now)],
        },
      }),
      gpaAndRank(scope, ctx.user.id),
    ])
    const { gpa, rank } = gpaRank
    const semesterMatch = /semester\s*(\d+)/i.exec(scope.term.name)
    return {
      name: ctx.user.name,
      initials,
      email: ctx.user.email,
      cardLine1: studentRow?.rollNumber ?? scope.section.name,
      cardLine2:
        semesterMatch && gpa !== null
          ? `Sem ${semesterMatch[1]} · GPA ${gpa.toFixed(2)}`
          : semesterMatch
            ? `Sem ${semesterMatch[1]}`
            : scope.term.name,
      rank,
      pendingAssignments,
      unreadNotifications,
      lecturesToMark: 0,
      isStudent: true,
      isFaculty: false,
      // A STUDENT+COLLEGE_ADMIN user gets the admin nav (A2 fix) —
      // isAdmin is computed from roles, not hardcoded. isHod stays
      // false here: a student who also holds HOD keeps the student
      // nav, and hodNav only applies with isFaculty.
      isAdmin,
      isHod: false,
      collegeName,
      collegeLogoUrl,
      primaryColor,
      ...brandingShell,
      isPlatform: false,
    }
  }

  // College admin: the card shows the college name and the role; the
  // sidebar shows the admin nav (see AppSidebar). HoD is handled by
  // the faculty branch below — getFacultyScope already resolves
  // their department scope.
  const adminScope = await getAdminScope(ctx)
  if (adminScope?.canWrite) {
    return {
      name: ctx.user.name,
      initials,
      email: ctx.user.email,
      cardLine1: adminScope.collegeName,
      cardLine2: 'College Admin',
      rank: null,
      pendingAssignments: 0,
      unreadNotifications,
      lecturesToMark: 0,
      isStudent: false,
      isFaculty: false,
      isAdmin: true,
      isHod: false,
      collegeName,
      collegeLogoUrl,
      primaryColor,
      ...brandingShell,
      isPlatform: false,
    }
  }

  // Faculty / HoD: the card shows their department and class counts
  // (Phase 2 spec — the shell becomes role-aware for faculty). The
  // Attendance nav badge is today's lectures still to mark.
  const facultyScope = await getFacultyScope(ctx)
  if (facultyScope) {
    const counts = await getFacultyShellCounts(ctx, facultyScope)
    return {
      name: ctx.user.name,
      initials,
      email: ctx.user.email,
      cardLine1: facultyScope.department?.name ?? 'Faculty',
      cardLine2: `${counts.classCount} classes · ${counts.studentCount} students`,
      rank: null,
      pendingAssignments: 0,
      unreadNotifications,
      lecturesToMark: counts.lecturesToMark,
      isStudent: false,
      isFaculty: true,
      isAdmin: false,
      isHod,
      collegeName,
      collegeLogoUrl,
      primaryColor,
      ...brandingShell,
      isPlatform: false,
    }
  }

  // Platform super-admin (no college): the card says so plainly and
  // the sidebar switches to the platform nav (S1). A college-less
  // user who is NOT a super-admin is a misconfiguration — the generic
  // card below still renders, but no platform page will let them in.
  if (ctx.roles.includes('SUPER_ADMIN') && !ctx.collegeId) {
    return {
      name: ctx.user.name,
      initials,
      email: ctx.user.email,
      cardLine1: 'Platform Admin',
      cardLine2: 'All colleges',
      rank: null,
      pendingAssignments: 0,
      unreadNotifications,
      lecturesToMark: 0,
      isStudent: false,
      isFaculty: false,
      isAdmin: false,
      isHod: false,
      collegeName,
      collegeLogoUrl,
      primaryColor,
      ...brandingShell,
      isPlatform: true,
    }
  }

  // Admins (and anyone else with no student/faculty scope): the card
  // shows their role. Admins get the admin nav; the "staff tools
  // arrive" line no longer applies to them now that A2 ships the
  // admin console.
  return {
    name: ctx.user.name,
    initials,
    email: ctx.user.email,
    cardLine1: ctx.roles[0] ? (ROLE_LABELS[ctx.roles[0]] ?? 'Member') : 'Member',
    cardLine2: 'No college scope',
    rank: null,
    pendingAssignments: 0,
    unreadNotifications,
    lecturesToMark: 0,
    isStudent: false,
    isFaculty: false,
    isAdmin: false,
    isHod: false,
    collegeName,
    collegeLogoUrl,
    primaryColor,
    ...brandingShell,
    isPlatform: false,
  }
}
