import 'server-only'

import { cache } from 'react'

import type { Prisma } from '@prisma/client'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import { getCollegeSettings, type CollegeSettings } from './college-settings'
import { countAttendance, pct, type AttendanceStatusValue } from './attendance'

// Faculty data-access layer (Phase 2, F1). Mirrors the Phase 1
// getStudentScope pattern: ONE place where faculty pages read data —
// every query is scoped by college_id and, for faculty, by their
// FacultyAssignment rows for the active term. HoD scope is their
// department's assignments (view-only for other faculty's sessions)
// plus their own assignments, if any. Never trust the frontend.
//
// Dates and times are wall-clock UTC throughout, matching how the
// seed and the student pages treat heldAt: a lecture's date is the
// YYYY-MM-DD part of its heldAt ISO string and its start time the
// HH:MM part. "Today" is the server's calendar day.

// ---------------------------------------------------------------------------
// Scope — the faculty member's college, active term, assignments.
// ---------------------------------------------------------------------------

export type FacultyAssignmentView = {
  id: string
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  facultyId: string
  facultyName: string
}

export type FacultyScope = {
  collegeId: string
  collegeName: string
  attendanceThreshold: number
  term: { id: string; name: string; startDate: string; endDate: string }
  /** The HoD's department; null for plain faculty (their scope is
   * their assignments, not a department). */
  department: { id: string; name: string } | null
  isHod: boolean
  assignments: FacultyAssignmentView[]
  /** 'subjectId:sectionId' pairs the caller is personally assigned to
   * — only those may be marked by them. HoD-only users have none. */
  ownKeys: string[]
  subjectIds: string[]
  sectionIds: string[]
}

export function assignmentKey(subjectId: string, sectionId: string): string {
  return `${subjectId}:${sectionId}`
}

/** Exact (subjectId, sectionId) pairs for the caller's assignments —
 * never the cross product of the two id lists. A faculty member
 * assigned to (CSC601, A) and (CSC602, B) must not see the (CSC601, B)
 * lecture, which belongs to another faculty member. Every read query
 * below filters by these pairs. */
function assignmentPairs(scope: FacultyScope): { subjectId: string; sectionId: string }[] {
  return scope.assignments.map((a) => ({ subjectId: a.subjectId, sectionId: a.sectionId }))
}

/**
 * Resolve the signed-in faculty member's scope. Returns null when the
 * user holds neither FACULTY nor HOD, belongs to no college, or the
 * college has no active term — pages render a clear notice instead of
 * crashing. A faculty member WITH a scope but no assignments is NOT
 * null: the dashboard renders its empty state ("No classes assigned
 * yet") instead of an error.
 *
 * Request-scoped cached (React `cache()`), like getStudentScope.
 */
export const getFacultyScope = cache(async (ctx: AuthContext): Promise<FacultyScope | null> => {
  const isHod = ctx.roles.includes('HOD')
  const isFaculty = ctx.roles.includes('FACULTY')
  if ((!isFaculty && !isHod) || !ctx.collegeId) return null
  const collegeId = ctx.collegeId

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
  if (!college || !term) return null

  // HoD scope is their department's assignments for the active term,
  // plus their own assignments (an HoD who also teaches keeps their
  // own classes). Plain faculty see only their own assignments.
  const assignmentWhere: Prisma.FacultyAssignmentWhereInput = isHod
    ? {
        collegeId,
        termId: term.id,
        OR: [
          ...(user?.departmentId ? [{ subject: { departmentId: user.departmentId } }] : []),
          { facultyId: ctx.user.id },
        ],
      }
    : { collegeId, termId: term.id, facultyId: ctx.user.id }

  const rows = await prisma.facultyAssignment.findMany({
    where: assignmentWhere,
    select: {
      id: true,
      facultyId: true,
      subjectId: true,
      sectionId: true,
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
      faculty: { select: { name: true } },
    },
    orderBy: [{ subject: { code: 'asc' } }, { section: { name: 'asc' } }],
  })

  const seen = new Set<string>()
  const assignments: FacultyAssignmentView[] = []
  for (const r of rows) {
    if (seen.has(r.id)) continue
    seen.add(r.id)
    assignments.push({
      id: r.id,
      subjectId: r.subjectId,
      subjectCode: r.subject.code,
      subjectName: r.subject.name,
      sectionId: r.sectionId,
      sectionName: r.section.name,
      facultyId: r.facultyId,
      facultyName: r.faculty.name,
    })
  }

  let department: FacultyScope['department'] = null
  if (isHod && user?.departmentId) {
    const d = await prisma.department.findUnique({
      where: { id: user.departmentId },
      select: { id: true, name: true },
    })
    if (d) department = d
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
    department,
    isHod,
    assignments,
    ownKeys: assignments
      .filter((a) => a.facultyId === ctx.user.id)
      .map((a) => assignmentKey(a.subjectId, a.sectionId)),
    subjectIds: [...new Set(assignments.map((a) => a.subjectId))],
    sectionIds: [...new Set(assignments.map((a) => a.sectionId))],
  }
})

// ---------------------------------------------------------------------------
// Dates — wall-clock UTC, see the header note.
// ---------------------------------------------------------------------------

/** YYYY-MM-DD part of a Date (UTC). */
function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/** HH:MM part of a Date (UTC). */
function timeOf(d: Date): string {
  return d.toISOString().slice(11, 16)
}

/** heldAt for a lecture on `date` (YYYY-MM-DD) starting at `time` (HH:MM). */
export function heldAtFor(date: string, time: string): Date {
  return new Date(`${date}T${time}:00.000Z`)
}

/** Day of week for a Date, 0 = Monday ... 6 = Sunday (slots use 0 = Monday).
 * UTC, like the rest of this module — local day-of-week would shift
 * near midnight on non-UTC servers. Exported for the create action's
 * slot-weekday check; everything else in this module uses it internally. */
export function dayOfWeekOf(d: Date): number {
  return (d.getUTCDay() + 6) % 7
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setUTCDate(out.getUTCDate() + n)
  return out
}

// ---------------------------------------------------------------------------
// Session window / lock — from College.settings (F1 keys).
// ---------------------------------------------------------------------------

export function editWindowEndsAt(heldAt: Date, settings: CollegeSettings): Date {
  return new Date(heldAt.getTime() + settings.attendanceEditWindowHours * 3600000)
}

function lockEndsAt(heldAt: Date, settings: CollegeSettings): Date {
  return new Date(heldAt.getTime() + settings.attendanceLockHours * 3600000)
}

/** The lock is absolute: after it, no edit of any kind is possible. */
export function isSessionLocked(heldAt: Date, settings: CollegeSettings, now: Date): boolean {
  return now >= lockEndsAt(heldAt, settings)
}

/** Only the marking faculty member may edit, and only inside the
 * window (which the lock overrides when it is the shorter of the two). */
export function canEditSession(
  markedById: string | null,
  callerId: string,
  heldAt: Date,
  settings: CollegeSettings,
  now: Date,
): boolean {
  if (markedById !== callerId) return false
  if (isSessionLocked(heldAt, settings, now)) return false
  return now < editWindowEndsAt(heldAt, settings)
}

export type LectureState = 'not-started' | 'marked' | 'locked'

function lectureState(
  hasSession: boolean,
  heldAt: Date,
  settings: CollegeSettings,
  now: Date,
): LectureState {
  if (!hasSession) return 'not-started'
  return isSessionLocked(heldAt, settings, now) ? 'locked' : 'marked'
}

// ---------------------------------------------------------------------------
// Shared lookups
// ---------------------------------------------------------------------------

export type RosterStudent = { id: string; name: string; rollNumber: string | null }

/** ACTIVE-enrolled students for one subject + section + term, by roll
 * number. Only these students ever appear on a marking sheet. */
export async function getClassRoster(
  scope: FacultyScope,
  subjectId: string,
  sectionId: string,
): Promise<RosterStudent[]> {
  const rows = await prisma.enrolment.findMany({
    where: {
      collegeId: scope.collegeId,
      subjectId,
      sectionId,
      termId: scope.term.id,
      status: 'ACTIVE',
    },
    select: { student: { select: { id: true, name: true, rollNumber: true } } },
    orderBy: [{ student: { rollNumber: 'asc' } }, { student: { name: 'asc' } }],
  })
  return rows.map((r) => ({
    id: r.student.id,
    name: r.student.name,
    rollNumber: r.student.rollNumber,
  }))
}

/** The non-deleted session for one lecture, if it exists: same subject
 * + section + calendar date + start time. */
export async function findSessionForLecture(
  scope: FacultyScope,
  subjectId: string,
  sectionId: string,
  date: string,
  startTime: string,
): Promise<{ id: string; heldAt: Date; markedById: string | null } | null> {
  const dayStart = new Date(`${date}T00:00:00.000Z`)
  const dayEnd = addDays(dayStart, 1)
  const rows = await prisma.attendanceSession.findMany({
    where: {
      collegeId: scope.collegeId,
      subjectId,
      sectionId,
      termId: scope.term.id,
      deletedAt: null,
      heldAt: { gte: dayStart, lt: dayEnd },
    },
    select: { id: true, heldAt: true, markedById: true },
  })
  return rows.find((r) => timeOf(r.heldAt) === startTime) ?? null
}

// ---------------------------------------------------------------------------
// Dashboard — today's lectures, marking progress, grading + at-risk.
// ---------------------------------------------------------------------------

export type TodayLecture = {
  slotId: string | null
  sessionId: string | null
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  date: string
  startTime: string
  endTime: string
  room: string | null
  type: string
  facultyName: string
  state: LectureState
  canMark: boolean
  counts: { present: number; absent: number; late: number; excused: number } | null
}

export type FacultyDashboardData = {
  firstName: string
  termName: string
  date: string
  today: TodayLecture[]
  todayTotal: number
  todayMarked: number
  todayToMark: number
  classCount: number
  studentCount: number
  pendingGrading: number
  atRiskCount: number
}

function countByStatus(statuses: AttendanceStatusValue[]): {
  present: number
  absent: number
  late: number
  excused: number
} {
  const counts = { present: 0, absent: 0, late: 0, excused: 0 }
  for (const s of statuses) {
    if (s === 'PRESENT') counts.present += 1
    else if (s === 'ABSENT') counts.absent += 1
    else if (s === 'LATE') counts.late += 1
    else counts.excused += 1
  }
  return counts
}

export async function getFacultyDashboardData(
  ctx: AuthContext,
  scope: FacultyScope,
): Promise<FacultyDashboardData> {
  const now = new Date()
  const today = dateKey(now)
  const dow = dayOfWeekOf(now)
  const settings = await getCollegeSettings(scope.collegeId)

  // No assignments: nothing to show, and an empty OR list must never
  // reach Prisma — the old `in: []` filters safely matched nothing.
  if (scope.assignments.length === 0) {
    return {
      firstName: ctx.user.name.split(' ')[0] ?? ctx.user.name,
      termName: scope.term.name,
      date: today,
      today: [],
      todayTotal: 0,
      todayMarked: 0,
      todayToMark: 0,
      classCount: 0,
      studentCount: 0,
      pendingGrading: 0,
      atRiskCount: 0,
    }
  }

  const [slots, sessionsToday, pendingGrading, records, enrolments] = await Promise.all([
    prisma.timetableSlot.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        dayOfWeek: dow,
        OR: assignmentPairs(scope),
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        room: true,
        type: true,
        subjectId: true,
        sectionId: true,
        subject: { select: { code: true, name: true } },
        section: { select: { name: true } },
        faculty: { select: { name: true } },
      },
      orderBy: { startTime: 'asc' },
    }),
    prisma.attendanceSession.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        deletedAt: null,
        heldAt: {
          gte: new Date(`${today}T00:00:00.000Z`),
          lt: addDays(new Date(`${today}T00:00:00.000Z`), 1),
        },
      },
      select: {
        id: true,
        heldAt: true,
        subjectId: true,
        sectionId: true,
        markedById: true,
        records: { where: { deletedAt: null }, select: { status: true } },
      },
    }),
    prisma.submission.count({
      where: {
        collegeId: scope.collegeId,
        deletedAt: null,
        grade: null,
        assignment: {
          collegeId: scope.collegeId,
          termId: scope.term.id,
          OR: assignmentPairs(scope),
          deletedAt: null,
        },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: {
        collegeId: scope.collegeId,
        deletedAt: null,
        session: {
          termId: scope.term.id,
          OR: assignmentPairs(scope),
          deletedAt: null,
        },
      },
      select: { studentId: true, status: true, session: { select: { subjectId: true } } },
    }),
    prisma.enrolment.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        status: 'ACTIVE',
      },
      select: { studentId: true },
      distinct: ['studentId'],
    }),
  ])

  // Sessions for today, keyed by lecture (subject + section + time).
  const sessionByLecture = new Map<string, (typeof sessionsToday)[number]>()
  for (const s of sessionsToday) {
    sessionByLecture.set(`${s.subjectId}:${s.sectionId}:${timeOf(s.heldAt)}`, s)
  }

  const ownKeys = new Set(scope.ownKeys)
  const todayLectures: TodayLecture[] = slots
    .filter(
      (
        slot,
      ): slot is typeof slot & {
        subjectId: string
        subject: NonNullable<typeof slot.subject>
      } => slot.subjectId !== null && slot.subject !== null,
    )
    .map((slot) => {
      const subjectId = slot.subjectId
      const session = sessionByLecture.get(`${subjectId}:${slot.sectionId}:${slot.startTime}`)
      const heldAt = session?.heldAt ?? heldAtFor(today, slot.startTime)
      return {
        slotId: slot.id,
        sessionId: session?.id ?? null,
        subjectId,
        subjectCode: slot.subject.code,
        subjectName: slot.subject.name,
        sectionId: slot.sectionId,
        sectionName: slot.section.name,
        date: today,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        type: slot.type,
        facultyName: slot.faculty?.name ?? '',
        state: lectureState(Boolean(session), heldAt, settings, now),
        canMark: ownKeys.has(assignmentKey(subjectId, slot.sectionId)) && !session,
        counts: session
          ? countByStatus(session.records.map((r) => r.status as AttendanceStatusValue))
          : null,
      }
    })

  // Sessions today with no matching slot (manual sessions) still count
  // as marked lectures for the day.
  const slotLectureKeys = new Set(
    todayLectures.map((l) => `${l.subjectId}:${l.sectionId}:${l.startTime}`),
  )
  let manualMarked = 0
  for (const s of sessionsToday) {
    if (!slotLectureKeys.has(`${s.subjectId}:${s.sectionId}:${timeOf(s.heldAt)}`)) manualMarked += 1
  }

  // At-risk: a student counts once, in any assigned subject, when
  // their attendance % in that subject is strictly below threshold.
  const bySubjectStudent = new Map<string, AttendanceStatusValue[]>()
  for (const r of records) {
    const key = `${r.session.subjectId}:${r.studentId}`
    const list = bySubjectStudent.get(key) ?? []
    list.push(r.status as AttendanceStatusValue)
    bySubjectStudent.set(key, list)
  }
  const atRisk = new Set<string>()
  for (const [key, statuses] of bySubjectStudent) {
    const c = countAttendance(statuses)
    if (c.total > 0 && pct(c.attended, c.total) < scope.attendanceThreshold) {
      atRisk.add(key.split(':')[1])
    }
  }

  const todayMarked = todayLectures.filter((l) => l.state !== 'not-started').length + manualMarked
  const todayToMark = todayLectures.filter((l) => l.canMark).length

  return {
    firstName: ctx.user.name.split(' ')[0] ?? ctx.user.name,
    termName: scope.term.name,
    date: today,
    today: todayLectures,
    todayTotal: todayLectures.length + manualMarked,
    todayMarked,
    todayToMark,
    classCount: scope.assignments.length,
    studentCount: enrolments.length,
    pendingGrading,
    atRiskCount: atRisk.size,
  }
}

// ---------------------------------------------------------------------------
// Lecture list — dated occurrences for the marking window.
// ---------------------------------------------------------------------------

export type FacultyLectureListItem = TodayLecture & {
  markedByName: string | null
}

export async function getFacultyLectures(scope: FacultyScope): Promise<FacultyLectureListItem[]> {
  // No assignments: nothing to list, and an empty OR list must never
  // reach Prisma — the old `in: []` filters safely matched nothing.
  if (scope.assignments.length === 0) return []

  const now = new Date()
  const settings = await getCollegeSettings(scope.collegeId)
  const today = new Date(dateKey(now))
  const windowStart = addDays(today, -7)
  // Monday of the current week, then Saturday.
  const monday = addDays(today, -dayOfWeekOf(now))
  const windowEnd = addDays(monday, 5)

  const [slots, sessions] = await Promise.all([
    prisma.timetableSlot.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
      },
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        type: true,
        subjectId: true,
        sectionId: true,
        subject: { select: { code: true, name: true } },
        section: { select: { name: true } },
        faculty: { select: { name: true } },
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    }),
    prisma.attendanceSession.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        deletedAt: null,
      },
      select: {
        id: true,
        heldAt: true,
        subjectId: true,
        sectionId: true,
        markedById: true,
        markedBy: { select: { name: true } },
        records: { where: { deletedAt: null }, select: { status: true } },
      },
      orderBy: { heldAt: 'desc' },
      take: 200,
    }),
  ])

  const sessionByLecture = new Map<string, (typeof sessions)[number]>()
  for (const s of sessions) {
    sessionByLecture.set(
      `${s.subjectId}:${s.sectionId}:${dateKey(s.heldAt)}:${timeOf(s.heldAt)}`,
      s,
    )
  }

  const ownKeys = new Set(scope.ownKeys)
  const items: FacultyLectureListItem[] = []
  const seenLectureKeys = new Set<string>()

  // Slot occurrences inside the window.
  for (let d = new Date(windowStart); d <= windowEnd; d = addDays(d, 1)) {
    const date = dateKey(d)
    const dow = dayOfWeekOf(d)
    for (const slot of slots) {
      if (slot.dayOfWeek !== dow || !slot.subjectId || !slot.subject) continue
      const key = `${slot.subjectId}:${slot.sectionId}:${date}:${slot.startTime}`
      seenLectureKeys.add(key)
      const session = sessionByLecture.get(key)
      const heldAt = session?.heldAt ?? heldAtFor(date, slot.startTime)
      items.push({
        slotId: slot.id,
        sessionId: session?.id ?? null,
        subjectId: slot.subjectId,
        subjectCode: slot.subject.code,
        subjectName: slot.subject.name,
        sectionId: slot.sectionId,
        sectionName: slot.section.name,
        date,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        type: slot.type,
        facultyName: slot.faculty?.name ?? '',
        state: lectureState(Boolean(session), heldAt, settings, now),
        canMark: ownKeys.has(assignmentKey(slot.subjectId, slot.sectionId)) && !session,
        counts: session
          ? countByStatus(session.records.map((r) => r.status as AttendanceStatusValue))
          : null,
        markedByName: session?.markedBy?.name ?? null,
      })
    }
  }

  // Sessions with no slot occurrence (manual sessions, or lectures
  // whose slot was removed) — listed on their own.
  for (const s of sessions) {
    const key = `${s.subjectId}:${s.sectionId}:${dateKey(s.heldAt)}:${timeOf(s.heldAt)}`
    if (seenLectureKeys.has(key)) continue
    const subject = scope.assignments.find(
      (a) => a.subjectId === s.subjectId && a.sectionId === s.sectionId,
    )
    if (!subject) continue
    items.push({
      slotId: null,
      sessionId: s.id,
      subjectId: s.subjectId,
      subjectCode: subject.subjectCode,
      subjectName: subject.subjectName,
      sectionId: s.sectionId,
      sectionName: subject.sectionName,
      date: dateKey(s.heldAt),
      startTime: timeOf(s.heldAt),
      endTime: '',
      room: null,
      type: 'MANUAL',
      facultyName: s.markedBy?.name ?? '',
      state: lectureState(true, s.heldAt, settings, now),
      canMark: false,
      counts: countByStatus(s.records.map((r) => r.status as AttendanceStatusValue)),
      markedByName: s.markedBy?.name ?? null,
    })
  }

  items.sort((a, b) =>
    a.date === b.date ? (a.startTime < b.startTime ? -1 : 1) : a.date > b.date ? -1 : 1,
  )
  return items
}

// ---------------------------------------------------------------------------
// One session — mark / edit / view.
// ---------------------------------------------------------------------------

export type FacultySessionRecord = {
  id: string
  studentId: string
  studentName: string
  rollNumber: string | null
  status: AttendanceStatusValue
}

export type FacultySessionData = {
  sessionId: string
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  heldAt: string
  date: string
  startTime: string
  topic: string | null
  markedById: string | null
  markedByName: string | null
  counts: { present: number; absent: number; late: number; excused: number }
  records: FacultySessionRecord[]
  canEdit: boolean
  canDelete: boolean
  isLocked: boolean
  isOwn: boolean
  editWindowEndsAt: string
  lockEndsAt: string
}

/**
 * Load one session for the marking sheet. Returns null when the
 * session does not exist, belongs to another college/term, or is
 * outside the caller's scope — the page renders a notice, never data
 * it should not see.
 */
export async function getFacultySessionData(
  ctx: AuthContext,
  scope: FacultyScope,
  sessionId: string,
): Promise<FacultySessionData | null> {
  const now = new Date()
  const settings = await getCollegeSettings(scope.collegeId)
  const session = await prisma.attendanceSession.findFirst({
    where: { id: sessionId, collegeId: scope.collegeId, termId: scope.term.id, deletedAt: null },
    select: {
      id: true,
      heldAt: true,
      topic: true,
      subjectId: true,
      sectionId: true,
      markedById: true,
      markedBy: { select: { name: true } },
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
      records: {
        where: { deletedAt: null },
        select: {
          id: true,
          status: true,
          studentId: true,
          student: { select: { name: true, rollNumber: true } },
        },
        orderBy: [{ student: { rollNumber: 'asc' } }, { student: { name: 'asc' } }],
      },
    },
  })
  if (!session) return null
  if (
    !scope.assignments.some(
      (a) => a.subjectId === session.subjectId && a.sectionId === session.sectionId,
    )
  ) {
    return null
  }
  const canEdit = canEditSession(session.markedById, ctx.user.id, session.heldAt, settings, now)
  return {
    sessionId: session.id,
    subjectId: session.subjectId,
    subjectCode: session.subject.code,
    subjectName: session.subject.name,
    sectionId: session.sectionId,
    sectionName: session.section.name,
    heldAt: session.heldAt.toISOString(),
    date: dateKey(session.heldAt),
    startTime: timeOf(session.heldAt),
    topic: session.topic,
    markedById: session.markedById,
    markedByName: session.markedBy?.name ?? null,
    counts: countByStatus(session.records.map((r) => r.status as AttendanceStatusValue)),
    records: session.records.map((r) => ({
      id: r.id,
      studentId: r.studentId,
      studentName: r.student.name,
      rollNumber: r.student.rollNumber,
      status: r.status as AttendanceStatusValue,
    })),
    canEdit,
    // Deleting follows the same rule as editing: only the marker,
    // only inside the window. After the lock, history is history.
    canDelete: canEdit,
    isLocked: isSessionLocked(session.heldAt, settings, now),
    isOwn: session.markedById === ctx.user.id,
    editWindowEndsAt: editWindowEndsAt(session.heldAt, settings).toISOString(),
    lockEndsAt: lockEndsAt(session.heldAt, settings).toISOString(),
  }
}

// ---------------------------------------------------------------------------
// New session — from a slot, or manual for a subject + section.
// ---------------------------------------------------------------------------

export type NewSessionData =
  | { kind: 'not-assigned' }
  | { kind: 'exists'; sessionId: string }
  | {
      kind: 'pick'
      classes: {
        subjectId: string
        subjectCode: string
        subjectName: string
        sectionId: string
        sectionName: string
      }[]
    }
  | {
      kind: 'ready'
      subjectId: string
      subjectCode: string
      subjectName: string
      sectionId: string
      sectionName: string
      slotId: string | null
      date: string
      startTime: string
      endTime: string
      room: string | null
      type: string
      roster: RosterStudent[]
    }

/**
 * Resolve the marking sheet for a new session. `slotId` takes a
 * scheduled lecture; otherwise `subjectId` + `sectionId` (+ optional
 * `date` / `startTime`, defaulting to today at 09:00) make a manual
 * session. With neither, the caller picks a class first ('pick').
 * Returns 'not-assigned' when the caller may not mark this class and
 * 'exists' with the session id when the lecture already has one (the
 * page links to it instead of offering a second sheet).
 */
export async function getNewSessionData(
  ctx: AuthContext,
  scope: FacultyScope,
  opts: {
    slotId?: string
    subjectId?: string
    sectionId?: string
    date?: string
    startTime?: string
  },
): Promise<NewSessionData> {
  const ownKeys = new Set(scope.ownKeys)

  if (!opts.slotId && !opts.subjectId && !opts.sectionId) {
    const classes = scope.assignments
      .filter((a) => ownKeys.has(assignmentKey(a.subjectId, a.sectionId)))
      .map((a) => ({
        subjectId: a.subjectId,
        subjectCode: a.subjectCode,
        subjectName: a.subjectName,
        sectionId: a.sectionId,
        sectionName: a.sectionName,
      }))
    return { kind: 'pick', classes }
  }

  if (opts.slotId) {
    const slot = await prisma.timetableSlot.findFirst({
      where: { id: opts.slotId, collegeId: scope.collegeId, termId: scope.term.id },
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        type: true,
        subjectId: true,
        sectionId: true,
        subject: { select: { code: true, name: true } },
        section: { select: { name: true } },
      },
    })
    if (!slot || !slot.subjectId || !slot.subject) return { kind: 'not-assigned' }
    if (!ownKeys.has(assignmentKey(slot.subjectId, slot.sectionId))) {
      return { kind: 'not-assigned' }
    }
    // The slot recurs weekly; the lecture being marked is the
    // occurrence on the date the caller asked for (?date=..., always
    // sent by the dashboard/list Mark buttons), falling back to the
    // next occurrence of its weekday on or after today. A ?date whose
    // weekday does not match the slot is ignored — the lecture would
    // not be this slot's occurrence.
    const now = new Date()
    const today = new Date(dateKey(now))
    let date: string
    if (
      opts.date &&
      /^\d{4}-\d{2}-\d{2}$/.test(opts.date) &&
      dayOfWeekOf(new Date(`${opts.date}T00:00:00.000Z`)) === slot.dayOfWeek
    ) {
      date = opts.date
    } else {
      const occurrence = addDays(today, (slot.dayOfWeek - dayOfWeekOf(now) + 7) % 7)
      date = dateKey(occurrence)
    }
    const existing = await findSessionForLecture(
      scope,
      slot.subjectId,
      slot.sectionId,
      date,
      slot.startTime,
    )
    if (existing) return { kind: 'exists', sessionId: existing.id }
    const roster = await getClassRoster(scope, slot.subjectId, slot.sectionId)
    return {
      kind: 'ready',
      subjectId: slot.subjectId,
      subjectCode: slot.subject.code,
      subjectName: slot.subject.name,
      sectionId: slot.sectionId,
      sectionName: slot.section.name,
      slotId: slot.id,
      date,
      startTime: slot.startTime,
      endTime: slot.endTime,
      room: slot.room,
      type: slot.type,
      roster,
    }
  }

  if (!opts.subjectId || !opts.sectionId) return { kind: 'not-assigned' }
  const assignment = scope.assignments.find(
    (a) => a.subjectId === opts.subjectId && a.sectionId === opts.sectionId,
  )
  if (!assignment || !ownKeys.has(assignmentKey(opts.subjectId, opts.sectionId))) {
    return { kind: 'not-assigned' }
  }
  const date = opts.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date) ? opts.date : dateKey(new Date())
  const startTime =
    opts.startTime && /^([01]\d|2[0-3]):[0-5]\d$/.test(opts.startTime) ? opts.startTime : '09:00'
  const existing = await findSessionForLecture(
    scope,
    opts.subjectId,
    opts.sectionId,
    date,
    startTime,
  )
  if (existing) return { kind: 'exists', sessionId: existing.id }
  const roster = await getClassRoster(scope, opts.subjectId, opts.sectionId)
  return {
    kind: 'ready',
    subjectId: assignment.subjectId,
    subjectCode: assignment.subjectCode,
    subjectName: assignment.subjectName,
    sectionId: assignment.sectionId,
    sectionName: assignment.sectionName,
    slotId: null,
    date,
    startTime,
    endTime: '',
    room: null,
    type: 'MANUAL',
    roster,
  }
}

// ---------------------------------------------------------------------------
// Shell — faculty class counts for the sidebar card (Phase 2 spec).
// ---------------------------------------------------------------------------

export async function getFacultyShellCounts(
  ctx: AuthContext,
  scope: FacultyScope,
): Promise<{ classCount: number; studentCount: number; lecturesToMark: number }> {
  // No assignments: all counts are zero, and an empty OR list must
  // never reach Prisma — the old `in: []` filters safely matched nothing.
  if (scope.assignments.length === 0) {
    return { classCount: 0, studentCount: 0, lecturesToMark: 0 }
  }

  const now = new Date()
  const today = dateKey(now)
  const dow = dayOfWeekOf(now)
  const [students, slots, sessionsToday] = await Promise.all([
    prisma.enrolment.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        status: 'ACTIVE',
      },
      select: { studentId: true },
      distinct: ['studentId'],
    }),
    prisma.timetableSlot.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        dayOfWeek: dow,
        OR: assignmentPairs(scope),
      },
      select: { subjectId: true, sectionId: true, startTime: true },
    }),
    prisma.attendanceSession.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        deletedAt: null,
        heldAt: {
          gte: new Date(`${today}T00:00:00.000Z`),
          lt: addDays(new Date(`${today}T00:00:00.000Z`), 1),
        },
      },
      select: { subjectId: true, sectionId: true, heldAt: true },
    }),
  ])
  const markedToday = new Set(
    sessionsToday.map((s) => `${s.subjectId}:${s.sectionId}:${timeOf(s.heldAt)}`),
  )
  const ownKeys = new Set(scope.ownKeys)
  const lecturesToMark = slots.filter(
    (s) =>
      s.subjectId &&
      ownKeys.has(assignmentKey(s.subjectId, s.sectionId)) &&
      !markedToday.has(`${s.subjectId}:${s.sectionId}:${s.startTime}`),
  ).length
  return { classCount: scope.assignments.length, studentCount: students.length, lecturesToMark }
}
