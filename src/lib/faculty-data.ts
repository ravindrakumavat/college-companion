import 'server-only'

import { cache } from 'react'

import type { Prisma } from '@prisma/client'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import { getCollegeSettings, type CollegeSettings } from './college-settings'
import { countAttendance, pct, type AttendanceStatusValue, isAtRisk } from './attendance'
import { formatBytes } from './utils'
import { assignmentFileKeyPrefix } from './files/storage'
import { publishedSlotWhere } from './timetable'
import { pairKey } from './pairs'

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
  return pairKey(subjectId, sectionId)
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
// Faculty complaint scope — complaints carry no term, so, unlike
// getFacultyScope, this does not require an active term: a term gap
// must not cut faculty/HoD off from the complaint queue (A4 fix
// round). The HoD's department comes from their own user row, the
// same source loadComplaintForStaff uses.
// ---------------------------------------------------------------------------

export type FacultyComplaintScope = {
  collegeId: string
  isHod: boolean
  /** The HoD's department; null for plain faculty (their queue is
   * their assigned complaints, not a department). */
  department: { id: string; name: string } | null
}

export async function getFacultyComplaintScope(
  ctx: AuthContext,
): Promise<FacultyComplaintScope | null> {
  const isHod = ctx.roles.includes('HOD')
  const isFaculty = ctx.roles.includes('FACULTY')
  if ((!isFaculty && !isHod) || !ctx.collegeId) return null

  let department: FacultyComplaintScope['department'] = null
  if (isHod) {
    const user = await prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { departmentId: true },
    })
    if (user?.departmentId) {
      const d = await prisma.department.findUnique({
        where: { id: user.departmentId },
        select: { id: true, name: true },
      })
      if (d) department = d
    }
  }

  return { collegeId: ctx.collegeId, isHod, department }
}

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
  /** A3: an unpublished slot is a cancelled lecture — faculty see it
   * on the dashboard, marked as unpublished, with no Mark button. */
  published: boolean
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
        published: true,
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
        // No LIVE grade — a soft-deleted grade (a resubmission clears
        // the grade) counts as ungraded, the same rule as the F2
        // grading sheet and the F4 ungraded count. `grade: null`
        // would mean "no Grade row at all" and miss resubmitted work.
        grade: { isNot: { deletedAt: null } },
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
        // An unpublished slot is a cancelled lecture: visible on the
        // dashboard (marked as such) but never markable.
        canMark:
          ownKeys.has(assignmentKey(subjectId, slot.sectionId)) && !session && slot.published,
        published: slot.published,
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
    if (isAtRisk(c.attended, c.total, scope.attendanceThreshold)) {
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
        // A3: unpublished slots are cancelled lectures — they have
        // nothing to mark, so they never appear in the marking list
        // (they still show on the faculty dashboard, marked as such).
        ...publishedSlotWhere(scope.collegeId, scope.term.id),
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
        // The slot query above filters published: true — every
        // lecture in this list is a published slot's occurrence.
        published: true,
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
      // A manual session has no slot; it is a lecture that was held,
      // so it is published in the sense the dashboard cares about.
      published: true,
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
        published: true,
        subjectId: true,
        sectionId: true,
        subject: { select: { code: true, name: true } },
        section: { select: { name: true } },
      },
    })
    // A3: an unpublished slot is a cancelled lecture — it cannot be
    // marked, even by a forged ?slotId= link.
    if (!slot || !slot.subjectId || !slot.subject || !slot.published)
      return { kind: 'not-assigned' }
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
        // A3: the badge counts lectures still to mark — a cancelled
        // (unpublished) lecture is not one.
        ...publishedSlotWhere(scope.collegeId, scope.term.id),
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

// ---------------------------------------------------------------------------
// Assignments (F2) — list, detail, grading sheet.
// ---------------------------------------------------------------------------

export type AssignmentFileView = {
  id: string
  fileName: string
  sizeBytes: number
  createdAt: string
}

/**
 * Files attached to one assignment. The linkage is the storage-key
 * prefix (see StorageKind in files/storage.ts): the File model has no
 * assignmentId column, so a file belongs to the assignment exactly
 * when its storage key starts with the assignment's prefix. Only
 * non-deleted rows are ever listed.
 */
export async function getAssignmentFiles(
  collegeId: string,
  assignmentId: string,
): Promise<AssignmentFileView[]> {
  const rows = await prisma.file.findMany({
    where: {
      collegeId,
      deletedAt: null,
      storageKey: { startsWith: assignmentFileKeyPrefix(collegeId, assignmentId) },
    },
    select: { id: true, fileName: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })
  return rows.map((r) => ({
    id: r.id,
    fileName: r.fileName,
    sizeBytes: r.sizeBytes,
    createdAt: r.createdAt.toISOString(),
  }))
}

export type FacultyAssignmentListItem = {
  id: string
  title: string
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string | null
  sectionName: string | null
  dueDate: string
  totalMarks: number | null
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
  createdByName: string | null
  submittedCount: number
  gradedCount: number
  releasedCount: number
  studentCount: number
  /** Personally assigned to this class — may publish / close / edit /
   * grade it. HoD view-only rows are false. */
  canWrite: boolean
}

export type FacultyAssignmentFilter = {
  q?: string
  status?: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
  page: number
}

/** The caller's assignments for the active term, with submission
 * counts. Exact-pair scoped (see assignmentPairs): a faculty member
 * sees only their own classes, an HoD their department's. */
export async function getFacultyAssignments(
  scope: FacultyScope,
  filter: FacultyAssignmentFilter,
): Promise<{
  items: FacultyAssignmentListItem[]
  total: number
  totalPages: number
  page: number
}> {
  const pageSize = 10
  if (scope.assignments.length === 0) {
    return { items: [], total: 0, totalPages: 1, page: 1 }
  }
  const searchClause: Prisma.AssignmentWhereInput | null = filter.q
    ? {
        OR: [
          { title: { contains: filter.q, mode: 'insensitive' } },
          { subject: { name: { contains: filter.q, mode: 'insensitive' } } },
        ],
      }
    : null
  const where: Prisma.AssignmentWhereInput = {
    collegeId: scope.collegeId,
    termId: scope.term.id,
    OR: assignmentPairs(scope),
    deletedAt: null,
    ...(filter.status ? { status: filter.status } : {}),
    ...(searchClause ? { AND: [searchClause] } : {}),
  }
  const total = await prisma.assignment.count({ where })
  // Page clamp, mirroring the shared paginate() helper — inlined here
  // rather than imported because student-data.ts already imports this
  // module (getFacultyScope for the shell), so importing it back would
  // cycle the two data layers.
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(filter.page, totalPages)
  const rows = await prisma.assignment.findMany({
    where,
    select: {
      id: true,
      title: true,
      subjectId: true,
      sectionId: true,
      dueDate: true,
      totalMarks: true,
      status: true,
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
      createdBy: { select: { name: true } },
      submissions: {
        where: { deletedAt: null },
        select: { grade: { select: { released: true }, where: { deletedAt: null } } },
      },
    },
    orderBy: { dueDate: 'asc' },
    skip: (safePage - 1) * pageSize,
    take: pageSize,
  })
  // Roster size per assignment, for the "submitted X / Y" counts.
  // Scoped to the caller's assignment pairs — no need to count the
  // whole college to size a handful of classes.
  const enrolments = await prisma.enrolment.groupBy({
    by: ['subjectId', 'sectionId'],
    where: {
      collegeId: scope.collegeId,
      termId: scope.term.id,
      status: 'ACTIVE',
      OR: assignmentPairs(scope),
    },
    _count: { _all: true },
  })
  const rosterSize = new Map(
    enrolments.map((e) => [`${e.subjectId}:${e.sectionId}`, e._count._all]),
  )
  return {
    items: rows.map((a) => {
      const submitted = a.submissions.length
      const graded = a.submissions.filter((s) => s.grade && !s.grade.released).length
      const released = a.submissions.filter((s) => s.grade?.released).length
      return {
        id: a.id,
        title: a.title,
        subjectId: a.subjectId,
        subjectCode: a.subject.code,
        subjectName: a.subject.name,
        sectionId: a.sectionId,
        sectionName: a.section?.name ?? null,
        dueDate: a.dueDate.toISOString(),
        totalMarks: a.totalMarks,
        status: a.status,
        createdByName: a.createdBy?.name ?? null,
        submittedCount: submitted,
        gradedCount: graded,
        releasedCount: released,
        studentCount: rosterSize.get(`${a.subjectId}:${a.sectionId}`) ?? 0,
        canWrite: scope.ownKeys.includes(assignmentKey(a.subjectId, a.sectionId ?? '')),
      }
    }),
    total,
    totalPages,
    page: safePage,
  }
}

export type FacultyAssignmentDetail = {
  id: string
  title: string
  description: string
  dueDate: string
  totalMarks: number | null
  rubric: string | null
  allowLate: boolean
  resubmissionAllowed: boolean
  status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string | null
  sectionName: string | null
  createdById: string | null
  createdByName: string | null
  files: AssignmentFileView[]
  /** Personally assigned to this class — may create / edit / grade /
   * publish / close / release it. */
  canWrite: boolean
  /** In scope at all (own assignment, or HoD department) — may view. */
  canView: boolean
}

/**
 * One assignment for the edit page. Returns null when the assignment
 * does not exist, belongs to another college/term, or is outside the
 * caller's scope — the page renders a notice, never data it should
 * not see.
 */
export async function getFacultyAssignmentDetail(
  ctx: AuthContext,
  scope: FacultyScope,
  assignmentId: string,
): Promise<FacultyAssignmentDetail | null> {
  const row = await prisma.assignment.findFirst({
    where: { id: assignmentId, collegeId: scope.collegeId, termId: scope.term.id, deletedAt: null },
    select: {
      id: true,
      title: true,
      description: true,
      dueDate: true,
      totalMarks: true,
      rubric: true,
      allowLate: true,
      resubmissionAllowed: true,
      status: true,
      subjectId: true,
      sectionId: true,
      createdById: true,
      createdBy: { select: { name: true } },
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
    },
  })
  if (!row) return null
  const inScope = scope.assignments.some(
    (a) => a.subjectId === row.subjectId && a.sectionId === row.sectionId,
  )
  if (!inScope) return null
  const files = await getAssignmentFiles(scope.collegeId, row.id)
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueDate: row.dueDate.toISOString(),
    totalMarks: row.totalMarks,
    rubric: row.rubric,
    allowLate: row.allowLate,
    resubmissionAllowed: row.resubmissionAllowed,
    status: row.status,
    subjectId: row.subjectId,
    subjectCode: row.subject.code,
    subjectName: row.subject.name,
    sectionId: row.sectionId,
    sectionName: row.section?.name ?? null,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
    files,
    canWrite: scope.ownKeys.includes(assignmentKey(row.subjectId, row.sectionId ?? '')),
    canView: true,
  }
}

export type GradeRowStatus = 'not-submitted' | 'submitted' | 'late' | 'graded' | 'released'

export type GradeRow = {
  studentId: string
  studentName: string
  rollNumber: string | null
  status: GradeRowStatus
  submittedAt: string | null
  isLate: boolean
  submissionId: string | null
  fileName: string | null
  grade: {
    id: string
    marks: number | null
    totalMarks: number | null
    gradeLetter: string | null
    feedback: string | null
    released: boolean
  } | null
}

export type FacultyGradeData = {
  assignment: {
    id: string
    title: string
    subjectCode: string
    subjectName: string
    sectionName: string | null
    dueDate: string
    totalMarks: number | null
    status: 'DRAFT' | 'PUBLISHED' | 'CLOSED'
    createdByName: string | null
  }
  rows: GradeRow[]
  totalStudents: number
  submittedCount: number
  gradedCount: number
  releasedCount: number
  /** Unreleased grades waiting for the bulk release. */
  releasableCount: number
  canWrite: boolean
  canView: boolean
}

/**
 * The grading sheet for one assignment: every ACTIVE-enrolled
 * student, their submission (if any) and their grade (if any). A
 * submission with a soft-deleted grade counts as submitted — the
 * grade was cleared when the student resubmitted, and the teacher
 * grades the new file. Returns null outside the caller's scope.
 */
export async function getFacultyAssignmentForGrade(
  ctx: AuthContext,
  scope: FacultyScope,
  assignmentId: string,
): Promise<FacultyGradeData | null> {
  const row = await prisma.assignment.findFirst({
    where: { id: assignmentId, collegeId: scope.collegeId, termId: scope.term.id, deletedAt: null },
    select: {
      id: true,
      title: true,
      dueDate: true,
      totalMarks: true,
      status: true,
      subjectId: true,
      sectionId: true,
      createdBy: { select: { name: true } },
      subject: { select: { code: true, name: true } },
      section: { select: { name: true } },
    },
  })
  if (!row) return null
  const inScope = scope.assignments.some(
    (a) => a.subjectId === row.subjectId && a.sectionId === row.sectionId,
  )
  if (!inScope) return null

  const [roster, submissions] = await Promise.all([
    // Assignments created through the UI always have a section, but
    // the schema allows null: then the roster is every ACTIVE
    // enrolment in the subject + term, across sections.
    row.sectionId
      ? getClassRoster(scope, row.subjectId, row.sectionId)
      : prisma.enrolment
          .findMany({
            where: {
              collegeId: scope.collegeId,
              subjectId: row.subjectId,
              termId: scope.term.id,
              status: 'ACTIVE',
            },
            select: { student: { select: { id: true, name: true, rollNumber: true } } },
            orderBy: [{ student: { rollNumber: 'asc' } }, { student: { name: 'asc' } }],
          })
          .then((rows) =>
            rows.map((r) => ({
              id: r.student.id,
              name: r.student.name,
              rollNumber: r.student.rollNumber,
            })),
          ),
    prisma.submission.findMany({
      where: { assignmentId: row.id, collegeId: scope.collegeId, deletedAt: null },
      select: {
        id: true,
        studentId: true,
        submittedAt: true,
        isLate: true,
        file: { select: { fileName: true } },
        grade: {
          where: { deletedAt: null },
          select: {
            id: true,
            marks: true,
            totalMarks: true,
            gradeLetter: true,
            feedback: true,
            released: true,
          },
        },
      },
    }),
  ])
  const byStudent = new Map(submissions.map((s) => [s.studentId, s]))
  const rows: GradeRow[] = roster.map((student) => {
    const sub = byStudent.get(student.id)
    const grade = sub?.grade ?? null
    let status: GradeRowStatus = 'not-submitted'
    if (sub) {
      if (grade?.released) status = 'released'
      else if (grade) status = 'graded'
      else if (sub.isLate) status = 'late'
      else status = 'submitted'
    }
    return {
      studentId: student.id,
      studentName: student.name,
      rollNumber: student.rollNumber,
      status,
      submittedAt: sub ? sub.submittedAt.toISOString() : null,
      isLate: sub?.isLate ?? false,
      submissionId: sub?.id ?? null,
      fileName: sub?.file?.fileName ?? null,
      grade: grade
        ? {
            id: grade.id,
            marks: grade.marks === null ? null : Number(grade.marks),
            totalMarks: grade.totalMarks === null ? null : Number(grade.totalMarks),
            gradeLetter: grade.gradeLetter,
            feedback: grade.feedback,
            released: grade.released,
          }
        : null,
    }
  })
  const submittedCount = rows.filter((r) => r.status !== 'not-submitted').length
  const gradedCount = rows.filter((r) => r.status === 'graded').length
  const releasedCount = rows.filter((r) => r.status === 'released').length
  return {
    assignment: {
      id: row.id,
      title: row.title,
      subjectCode: row.subject.code,
      subjectName: row.subject.name,
      sectionName: row.section?.name ?? null,
      dueDate: row.dueDate.toISOString(),
      totalMarks: row.totalMarks,
      status: row.status,
      createdByName: row.createdBy?.name ?? null,
    },
    rows,
    totalStudents: roster.length,
    submittedCount,
    gradedCount,
    releasedCount,
    releasableCount: gradedCount,
    canWrite: scope.ownKeys.includes(assignmentKey(row.subjectId, row.sectionId ?? '')),
    canView: true,
  }
}

// ---------------------------------------------------------------------------
// Classes (F4) — read-only class view: roster, risk, submissions.
// ---------------------------------------------------------------------------

export type FacultyClassListItem = {
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  facultyName: string
  studentCount: number
  /** Class attendance % over the ACTIVE roster's records, or null
   * when no session has been marked yet. */
  avgAttendance: number | null
  /** Submissions with no live grade — a soft-deleted grade counts as
   * ungraded, the same rule as the F2 grading sheet (a resubmission
   * clears the grade and the teacher grades the new file). */
  ungradedCount: number
  /** Personally assigned to this class — may mark and grade it. HoD
   * view-only rows are false. */
  canWrite: boolean
}

/** The caller's classes for the active term, with enrolment count,
 * average attendance and ungraded-submission count. Exact-pair scoped
 * (see assignmentPairs): a faculty member sees only their own
 * classes, an HoD their department's. */
export async function getFacultyClasses(scope: FacultyScope): Promise<FacultyClassListItem[]> {
  if (scope.assignments.length === 0) return []

  const [enrolments, records, submissions] = await Promise.all([
    prisma.enrolment.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        OR: assignmentPairs(scope),
        status: 'ACTIVE',
      },
      select: { subjectId: true, sectionId: true, studentId: true },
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
      select: {
        status: true,
        studentId: true,
        session: { select: { subjectId: true, sectionId: true } },
      },
    }),
    prisma.submission.findMany({
      where: {
        collegeId: scope.collegeId,
        deletedAt: null,
        assignment: {
          collegeId: scope.collegeId,
          termId: scope.term.id,
          OR: assignmentPairs(scope),
          deletedAt: null,
        },
      },
      select: {
        assignment: { select: { subjectId: true, sectionId: true } },
        grade: { where: { deletedAt: null }, select: { id: true } },
      },
    }),
  ])

  // ACTIVE roster ids per class — the average counts only students
  // actually enrolled now, so it matches the roster the detail page
  // shows (a student who left mid-term does not drag the average).
  const rosterIds = new Map<string, Set<string>>()
  const studentCount = new Map<string, number>()
  for (const e of enrolments) {
    const key = assignmentKey(e.subjectId, e.sectionId)
    const ids = rosterIds.get(key) ?? new Set<string>()
    ids.add(e.studentId)
    rosterIds.set(key, ids)
    studentCount.set(key, (studentCount.get(key) ?? 0) + 1)
  }

  const statusesByClass = new Map<string, AttendanceStatusValue[]>()
  for (const r of records) {
    const key = assignmentKey(r.session.subjectId, r.session.sectionId)
    if (!rosterIds.get(key)?.has(r.studentId)) continue
    const list = statusesByClass.get(key) ?? []
    list.push(r.status as AttendanceStatusValue)
    statusesByClass.set(key, list)
  }

  const ungradedByClass = new Map<string, number>()
  for (const s of submissions) {
    if (s.grade) continue
    // Section-less assignments belong to no class (a class is a
    // subject + section pair), so their submissions count nowhere.
    if (!s.assignment.sectionId) continue
    const key = assignmentKey(s.assignment.subjectId, s.assignment.sectionId)
    ungradedByClass.set(key, (ungradedByClass.get(key) ?? 0) + 1)
  }

  return scope.assignments.map((a) => {
    const key = assignmentKey(a.subjectId, a.sectionId)
    const c = countAttendance(statusesByClass.get(key) ?? [])
    return {
      subjectId: a.subjectId,
      subjectCode: a.subjectCode,
      subjectName: a.subjectName,
      sectionId: a.sectionId,
      sectionName: a.sectionName,
      facultyName: a.facultyName,
      studentCount: studentCount.get(key) ?? 0,
      avgAttendance: c.total > 0 ? pct(c.attended, c.total) : null,
      ungradedCount: ungradedByClass.get(key) ?? 0,
      canWrite: scope.ownKeys.includes(key),
    }
  })
}

export type ClassSubmissionStatus = 'submitted' | 'late' | 'missing' | 'graded' | 'not-submitted'

export type ClassAssignmentSummary = {
  id: string
  title: string
  dueDate: string
  totalMarks: number | null
  status: 'PUBLISHED' | 'CLOSED'
}

export type ClassStudentSubmission = {
  status: ClassSubmissionStatus
  submittedAt: string | null
  marks: number | null
  totalMarks: number | null
  gradeLetter: string | null
  released: boolean
}

export type ClassStudentRow = {
  studentId: string
  studentName: string
  rollNumber: string | null
  attended: number
  total: number
  attendancePct: number
  atRisk: boolean
  submissions: Record<string, ClassStudentSubmission>
}

export type FacultyClassDetail = {
  subjectId: string
  subjectCode: string
  subjectName: string
  sectionId: string
  sectionName: string
  facultyName: string
  termName: string
  threshold: number
  studentCount: number
  atRiskCount: number
  avgAttendance: number | null
  assignments: ClassAssignmentSummary[]
  rows: ClassStudentRow[]
  total: number
  totalPages: number
  page: number
  /** Personally assigned to this class — may mark and grade it. HoD
   * view-only rows are false; the page still links into the F2 grade
   * sheet, which is itself read-only for HoD. */
  canWrite: boolean
}

/**
 * One class for the class view: the ACTIVE roster (paginated,
 * roll-number order), per-student attendance % vs the college
 * threshold with the at-risk flag, and per-assignment submission
 * status. Returns null when the class does not exist or is outside
 * the caller's scope — the page renders a notice, never data it
 * should not see. Read-only: no writes happen here.
 *
 * Submission status follows the F2 grading sheet: a grade (released
 * or not) is 'graded'; a submission without one is 'submitted' or
 * 'late' by its isLate flag; no submission past the due date is
 * 'missing'; no submission before the due date is 'not-submitted'
 * (the spec's three states do not cover work that is not due yet).
 */
export async function getFacultyClassDetail(
  scope: FacultyScope,
  subjectId: string,
  sectionId: string,
  page: number,
): Promise<FacultyClassDetail | null> {
  const assignment = scope.assignments.find(
    (a) => a.subjectId === subjectId && a.sectionId === sectionId,
  )
  if (!assignment) return null

  const pageSize = 20
  const total = await prisma.enrolment.count({
    where: {
      collegeId: scope.collegeId,
      subjectId,
      sectionId,
      termId: scope.term.id,
      status: 'ACTIVE',
    },
  })
  // Page clamp, mirroring the shared paginate() helper — inlined here
  // rather than imported because student-data.ts already imports this
  // module (getFacultyScope for the shell), so importing it back would
  // cycle the two data layers.
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(page, totalPages)

  const [rosterPage, rosterIds, assignments] = await Promise.all([
    prisma.enrolment.findMany({
      where: {
        collegeId: scope.collegeId,
        subjectId,
        sectionId,
        termId: scope.term.id,
        status: 'ACTIVE',
      },
      select: { student: { select: { id: true, name: true, rollNumber: true } } },
      orderBy: [{ student: { rollNumber: 'asc' } }, { student: { name: 'asc' } }],
      skip: (safePage - 1) * pageSize,
      take: pageSize,
    }),
    prisma.enrolment.findMany({
      where: {
        collegeId: scope.collegeId,
        subjectId,
        sectionId,
        termId: scope.term.id,
        status: 'ACTIVE',
      },
      select: { studentId: true },
    }),
    // Published + closed: a closed assignment was published, and its
    // submissions and grades are still the class's work. Drafts are
    // excluded — students cannot see or submit them.
    prisma.assignment.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        subjectId,
        sectionId,
        status: { in: ['PUBLISHED', 'CLOSED'] },
        deletedAt: null,
      },
      select: { id: true, title: true, dueDate: true, totalMarks: true, status: true },
      orderBy: { dueDate: 'asc' },
    }),
  ])

  const allStudentIds = rosterIds.map((r) => r.studentId)
  const pageStudentIds = rosterPage.map((r) => r.student.id)
  const now = new Date()

  const [records, submissions] = await Promise.all([
    allStudentIds.length === 0
      ? []
      : prisma.attendanceRecord.findMany({
          where: {
            collegeId: scope.collegeId,
            studentId: { in: allStudentIds },
            deletedAt: null,
            session: { termId: scope.term.id, subjectId, sectionId, deletedAt: null },
          },
          select: { studentId: true, status: true },
        }),
    assignments.length === 0 || pageStudentIds.length === 0
      ? []
      : prisma.submission.findMany({
          where: {
            assignmentId: { in: assignments.map((a) => a.id) },
            studentId: { in: pageStudentIds },
            collegeId: scope.collegeId,
            deletedAt: null,
          },
          select: {
            assignmentId: true,
            studentId: true,
            submittedAt: true,
            isLate: true,
            grade: {
              where: { deletedAt: null },
              select: { marks: true, totalMarks: true, gradeLetter: true, released: true },
            },
          },
        }),
  ])

  // Class aggregates over the whole roster (not just this page), so
  // the header counts do not change when the caller flips pages.
  const statusesByStudent = new Map<string, AttendanceStatusValue[]>()
  for (const r of records) {
    const list = statusesByStudent.get(r.studentId) ?? []
    list.push(r.status as AttendanceStatusValue)
    statusesByStudent.set(r.studentId, list)
  }
  let atRiskCount = 0
  let classAttended = 0
  let classTotal = 0
  const countsByStudent = new Map<string, { attended: number; total: number; pct: number }>()
  for (const studentId of allStudentIds) {
    const c = countAttendance(statusesByStudent.get(studentId) ?? [])
    const p = pct(c.attended, c.total)
    countsByStudent.set(studentId, { attended: c.attended, total: c.total, pct: p })
    classAttended += c.attended
    classTotal += c.total
    if (c.total > 0 && p < scope.attendanceThreshold) atRiskCount += 1
  }

  const submissionsByKey = new Map<string, (typeof submissions)[number]>()
  for (const s of submissions) {
    submissionsByKey.set(`${s.studentId}:${s.assignmentId}`, s)
  }

  const rows: ClassStudentRow[] = rosterPage.map((r) => {
    const counts = countsByStudent.get(r.student.id) ?? { attended: 0, total: 0, pct: 0 }
    const subs: Record<string, ClassStudentSubmission> = {}
    for (const a of assignments) {
      const sub = submissionsByKey.get(`${r.student.id}:${a.id}`)
      if (sub?.grade) {
        subs[a.id] = {
          status: 'graded',
          submittedAt: sub.submittedAt.toISOString(),
          marks: sub.grade.marks === null ? null : Number(sub.grade.marks),
          totalMarks: sub.grade.totalMarks === null ? null : Number(sub.grade.totalMarks),
          gradeLetter: sub.grade.gradeLetter,
          released: sub.grade.released,
        }
      } else if (sub) {
        subs[a.id] = {
          status: sub.isLate ? 'late' : 'submitted',
          submittedAt: sub.submittedAt.toISOString(),
          marks: null,
          totalMarks: null,
          gradeLetter: null,
          released: false,
        }
      } else {
        subs[a.id] = {
          status: now > a.dueDate ? 'missing' : 'not-submitted',
          submittedAt: null,
          marks: null,
          totalMarks: null,
          gradeLetter: null,
          released: false,
        }
      }
    }
    return {
      studentId: r.student.id,
      studentName: r.student.name,
      rollNumber: r.student.rollNumber,
      attended: counts.attended,
      total: counts.total,
      attendancePct: counts.pct,
      // At-risk is strictly below the college threshold, and only
      // when the student has any counted sessions at all.
      atRisk: counts.total > 0 && counts.pct < scope.attendanceThreshold,
      submissions: subs,
    }
  })

  return {
    subjectId: assignment.subjectId,
    subjectCode: assignment.subjectCode,
    subjectName: assignment.subjectName,
    sectionId: assignment.sectionId,
    sectionName: assignment.sectionName,
    facultyName: assignment.facultyName,
    termName: scope.term.name,
    threshold: scope.attendanceThreshold,
    studentCount: total,
    atRiskCount,
    avgAttendance: classTotal > 0 ? pct(classAttended, classTotal) : null,
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.title,
      dueDate: a.dueDate.toISOString(),
      totalMarks: a.totalMarks,
      // The query filters status to PUBLISHED | CLOSED, but Prisma
      // does not narrow the enum from the `in` filter — the ternary
      // makes the narrowing explicit.
      status: a.status === 'PUBLISHED' ? 'PUBLISHED' : 'CLOSED',
    })),
    rows,
    total,
    totalPages,
    page: safePage,
    canWrite: scope.ownKeys.includes(assignmentKey(subjectId, sectionId)),
  }
}

// Notes + announcements (Phase 2, F3)
// ---------------------------------------------------------------------------

export type FacultyNoteListItem = {
  id: string
  title: string
  subject: string
  subjectId: string
  sectionName: string | null
  sizeLabel: string
  uploadedAt: string
  pages: number | null
  type: string
  fileId: string | null
  /** Virus-scan status of the attached file (T3). */
  scanStatus: 'UNSCANNED' | 'PENDING' | 'CLEAN' | 'INFECTED'
  visibility: string
}

export type FacultyNotesFilter = {
  q?: string
  page: number
}

/**
 * The caller's own published notes (uploadedById = caller), newest
 * first. HoD sees their own notes here, not the department's — the
 * student notes page is where a class's shared notes live, and
 * deleting someone else's note is an admin action (A1), not a
 * faculty one.
 */
export async function getFacultyNotes(
  ctx: AuthContext,
  scope: FacultyScope,
  filter: FacultyNotesFilter,
): Promise<{
  items: FacultyNoteListItem[]
  total: number
  totalPages: number
  page: number
  weekCount: number
}> {
  const pageSize = 12
  const where: Prisma.NoteWhereInput = {
    collegeId: scope.collegeId,
    uploadedById: ctx.user.id,
    deletedAt: null,
    ...(filter.q ? { title: { contains: filter.q, mode: 'insensitive' } } : {}),
  }
  const total = await prisma.note.count({ where })
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(filter.page, totalPages)
  const [rows, weekCount] = await prisma.$transaction([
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
        file: {
          select: {
            id: true,
            sizeBytes: true,
            scanStatus: true,
            section: { select: { name: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (safePage - 1) * pageSize,
      take: pageSize,
    }),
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
      sectionName: n.file?.section?.name ?? null,
      sizeLabel: n.file ? formatBytes(n.file.sizeBytes) : '—',
      uploadedAt: n.createdAt.toISOString(),
      pages: n.pages,
      type: n.type,
      fileId: n.file?.id ?? null,
      scanStatus: n.file?.scanStatus ?? 'UNSCANNED',
      visibility: n.visibility,
    })),
    total,
    totalPages,
    page: safePage,
    weekCount,
  }
}

export type FacultyAnnouncementListItem = {
  id: string
  title: string
  body: string
  category: string
  /** 'Class' | 'Subject' | 'Department' | 'College'. */
  scopeLabel: string
  /** Human target: section / subject / department name, or the college. */
  targetLabel: string
  pinned: boolean
  postedAt: string
}

export type FacultyAnnouncementsFilter = {
  q?: string
  page: number
}

/**
 * The caller's own announcements (postedById = caller), pinned first,
 * then newest. Target names are resolved in batch — the Announcement
 * row stores only a target id, so the label comes from the section /
 * subject / department it points at.
 */
export async function getFacultyAnnouncements(
  ctx: AuthContext,
  // Only the college identity is needed: the list is the caller's own
  // announcements. A college admin (no faculty scope) passes the same
  // shape so they can post college-wide announcements (F3).
  scope: { collegeId: string; collegeName: string },
  filter: FacultyAnnouncementsFilter,
): Promise<{
  items: FacultyAnnouncementListItem[]
  total: number
  totalPages: number
  page: number
  pinnedCount: number
  weekCount: number
}> {
  const pageSize = 10
  const where: Prisma.AnnouncementWhereInput = {
    collegeId: scope.collegeId,
    postedById: ctx.user.id,
    deletedAt: null,
    ...(filter.q
      ? {
          OR: [
            { title: { contains: filter.q, mode: 'insensitive' } },
            { body: { contains: filter.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }
  const total = await prisma.announcement.count({ where })
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const safePage = Math.min(filter.page, totalPages)
  const [rows, pinnedCount, weekCount] = await prisma.$transaction([
    prisma.announcement.findMany({
      where,
      select: {
        id: true,
        title: true,
        body: true,
        category: true,
        targetScope: true,
        targetId: true,
        pinned: true,
        createdAt: true,
      },
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      skip: (safePage - 1) * pageSize,
      take: pageSize,
    }),
    prisma.announcement.count({ where: { ...where, pinned: true } }),
    prisma.announcement.count({
      where: { ...where, createdAt: { gte: new Date(Date.now() - 7 * 86400000) } },
    }),
  ])

  const sectionIds = rows
    .filter((r) => r.targetScope === 'SECTION' && r.targetId)
    .map((r) => r.targetId as string)
  const subjectIds = rows
    .filter((r) => r.targetScope === 'SUBJECT' && r.targetId)
    .map((r) => r.targetId as string)
  const departmentIds = rows
    .filter((r) => r.targetScope === 'DEPARTMENT' && r.targetId)
    .map((r) => r.targetId as string)
  const [sections, subjects, departments] = await Promise.all([
    sectionIds.length > 0
      ? prisma.section.findMany({
          where: { id: { in: sectionIds }, collegeId: scope.collegeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    subjectIds.length > 0
      ? prisma.subject.findMany({
          where: { id: { in: subjectIds }, collegeId: scope.collegeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
    departmentIds.length > 0
      ? prisma.department.findMany({
          where: { id: { in: departmentIds }, collegeId: scope.collegeId },
          select: { id: true, name: true },
        })
      : Promise.resolve([]),
  ])
  const sectionName = new Map(sections.map((s) => [s.id, s.name]))
  const subjectName = new Map(subjects.map((s) => [s.id, s.name]))
  const departmentName = new Map(departments.map((d) => [d.id, d.name]))

  return {
    items: rows.map((r) => {
      const scopeLabel =
        r.targetScope === 'SECTION'
          ? 'Class'
          : r.targetScope === 'SUBJECT'
            ? 'Subject'
            : r.targetScope === 'DEPARTMENT'
              ? 'Department'
              : 'College'
      const targetLabel =
        r.targetScope === 'SECTION'
          ? `Section ${sectionName.get(r.targetId ?? '') ?? '—'}`
          : r.targetScope === 'SUBJECT'
            ? (subjectName.get(r.targetId ?? '') ?? '—')
            : r.targetScope === 'DEPARTMENT'
              ? (departmentName.get(r.targetId ?? '') ?? '—')
              : scope.collegeName
      return {
        id: r.id,
        title: r.title,
        body: r.body,
        category: r.category,
        scopeLabel,
        targetLabel,
        pinned: r.pinned,
        postedAt: r.createdAt.toISOString(),
      }
    }),
    total,
    totalPages,
    page: safePage,
    pinnedCount,
    weekCount,
  }
}
