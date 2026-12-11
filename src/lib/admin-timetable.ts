import 'server-only'

import { cache } from 'react'

import { prisma } from './prisma'
import type { AuthContext } from './auth-server'
import { getCollegeSettings } from './college-settings'
import { timesOverlap } from './timetable'

// Admin timetable data layer (Phase 2, A3). ONE place where the
// /admin/timetable builder reads data — every query is scoped by
// college_id and the active term. HoD reads are department-scoped and
// read-only (canWrite false); the page hides every write control for
// them, and the actions re-check.
//
// This module is deliberately separate from the A1/A2 admin layers
// (src/lib/admin-data.ts on their branches): A3 was built on main
// before those slices merged, so it defines its own scope helper
// here; the parent reconciles the admin layers at rebase time.

export type AdminTimetableScope = {
  collegeId: string
  collegeName: string
  term: { id: string; name: string; startDate: string; endDate: string }
  /** COLLEGE_ADMIN may write; HoD may only view their department. */
  canWrite: boolean
  /** The HoD's department; null for college admins. */
  departmentId: string | null
}

/** Why the timetable cannot load for an otherwise in-scope caller:
 * the college has no active term, or an HoD has no department. The
 * page turns each reason into its own plain message instead of
 * blaming the term for both. */
export type AdminTimetableScopeProblem = { reason: 'no-active-term' | 'no-department' }

/** Resolve the caller's admin timetable scope. Returns null when the
 * user holds neither COLLEGE_ADMIN nor HOD, belongs to no college,
 * or the college row is missing. Returns a reason when the caller is
 * in scope but the timetable cannot load (no active term, or an HoD
 * with no department). A user holding both roles gets the admin
 * (write) scope. */
export const getAdminTimetableScope = cache(
  async (ctx: AuthContext): Promise<AdminTimetableScope | AdminTimetableScopeProblem | null> => {
    const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
    const isHod = ctx.roles.includes('HOD')
    if ((!isAdmin && !isHod) || !ctx.collegeId) return null
    const collegeId = ctx.collegeId

    const [college, term, user] = await Promise.all([
      prisma.college.findUnique({ where: { id: collegeId }, select: { name: true } }),
      prisma.term.findFirst({
        where: { collegeId, isActive: true },
        select: { id: true, name: true, startDate: true, endDate: true },
      }),
      prisma.user.findUnique({ where: { id: ctx.user.id }, select: { departmentId: true } }),
    ])
    if (!college) return null
    if (!term) return { reason: 'no-active-term' }
    // An HoD without a department has no department to view.
    if (!isAdmin && !user?.departmentId) return { reason: 'no-department' }
    return {
      collegeId,
      collegeName: college.name,
      term: {
        id: term.id,
        name: term.name,
        startDate: term.startDate.toISOString(),
        endDate: term.endDate.toISOString(),
      },
      canWrite: isAdmin,
      departmentId: isAdmin ? null : (user?.departmentId ?? null),
    }
  },
)

export type AdminSlotView = {
  id: string
  dayOfWeek: number
  startTime: string
  endTime: string
  sectionId: string
  sectionName: string
  subjectId: string | null
  subjectCode: string | null
  subjectName: string | null
  facultyId: string | null
  facultyName: string | null
  title: string | null
  room: string | null
  type: string
  isExam: boolean
  published: boolean
}

export type AdminTimetableData = {
  termName: string
  canWrite: boolean
  // Department code keeps same-named sections in different
  // departments distinguishable in the picker.
  sections: { id: string; name: string; batchName: string; departmentCode: string }[]
  subjects: { id: string; code: string; name: string; departmentId: string }[]
  faculty: { id: string; name: string; email: string }[]
  slots: AdminSlotView[]
  holidays: { date: string; name: string }[]
  rooms: string[]
}

/** Department filter for a slot: a subject slot belongs to its
 * subject's department; a titled, subject-less slot belongs to its
 * section's department (section → batch → programme → department). */
function departmentSlotWhere(departmentId: string) {
  return {
    OR: [
      { subject: { departmentId } },
      { subjectId: null, section: { batch: { programme: { departmentId } } } },
    ],
  }
}

export async function getAdminTimetableData(
  scope: AdminTimetableScope,
): Promise<AdminTimetableData> {
  const dept = scope.departmentId
  const [sections, subjects, faculty, slots, settings] = await Promise.all([
    prisma.section.findMany({
      where: {
        collegeId: scope.collegeId,
        ...(dept ? { batch: { programme: { departmentId: dept } } } : {}),
      },
      select: {
        id: true,
        name: true,
        batch: {
          select: {
            name: true,
            programme: { select: { department: { select: { code: true } } } },
          },
        },
      },
      orderBy: [{ batch: { name: 'asc' } }, { name: 'asc' }],
    }),
    prisma.subject.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        ...(dept ? { departmentId: dept } : {}),
      },
      select: { id: true, code: true, name: true, departmentId: true },
      orderBy: [{ code: 'asc' }],
    }),
    prisma.user.findMany({
      where: {
        collegeId: scope.collegeId,
        isActive: true,
        deletedAt: null,
        roles: { some: { role: { in: ['FACULTY', 'HOD'] } } },
        ...(dept ? { departmentId: dept } : {}),
      },
      select: { id: true, name: true, email: true },
      orderBy: { name: 'asc' },
    }),
    prisma.timetableSlot.findMany({
      where: {
        collegeId: scope.collegeId,
        termId: scope.term.id,
        ...(dept ? departmentSlotWhere(dept) : {}),
      },
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        sectionId: true,
        section: { select: { name: true } },
        subjectId: true,
        subject: { select: { code: true, name: true } },
        facultyId: true,
        faculty: { select: { name: true } },
        title: true,
        room: true,
        type: true,
        isExam: true,
        published: true,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }, { section: { name: 'asc' } }],
    }),
    getCollegeSettings(scope.collegeId),
  ])
  return {
    termName: scope.term.name,
    canWrite: scope.canWrite,
    sections: sections.map((s) => ({
      id: s.id,
      name: s.name,
      batchName: s.batch.name,
      departmentCode: s.batch.programme.department.code,
    })),
    subjects: subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      departmentId: s.departmentId,
    })),
    faculty: faculty.map((f) => ({ id: f.id, name: f.name, email: f.email })),
    slots: slots.map((s) => ({
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      sectionId: s.sectionId,
      sectionName: s.section.name,
      subjectId: s.subjectId,
      subjectCode: s.subject?.code ?? null,
      subjectName: s.subject?.name ?? null,
      facultyId: s.facultyId,
      facultyName: s.faculty?.name ?? null,
      title: s.title,
      room: s.room,
      type: s.type,
      isExam: s.isExam,
      published: s.published,
    })),
    holidays: settings.holidays
      .slice()
      .sort((a, b) => (a.date < b.date ? -1 : 1))
      .map((h) => ({ date: h.date, name: h.name })),
    rooms: [...new Set(slots.map((s) => s.room).filter((r): r is string => Boolean(r)))].sort(),
  }
}

// ---------------------------------------------------------------------------
// Conflict detection + held-session guard (used by the actions).
// ---------------------------------------------------------------------------

export type SlotInput = {
  dayOfWeek: number
  startTime: string
  endTime: string
  sectionId: string
  subjectId: string | null
  facultyId: string | null
  room: string | null
}

export type SlotConflict = {
  slotId: string
  kind: 'section' | 'faculty' | 'room'
  subjectName: string | null
  title: string | null
  sectionName: string
  dayOfWeek: number
  startTime: string
  endTime: string
  room: string | null
}

/** The first slot this input would clash with, if any. Checked in
 * the action before insert/update. Back-to-back slots (end == start)
 * are not conflicts — timesOverlap is strict. A slot never conflicts
 * with itself (excludeSlotId on edit). Only published slots conflict:
 * an unpublished slot is a cancelled lecture and occupies no room,
 * teacher, or section, so it blocks nothing — including a
 * replacement created in its place. */
export async function findSlotConflict(
  collegeId: string,
  termId: string,
  input: SlotInput,
  excludeSlotId?: string,
): Promise<SlotConflict | null> {
  const candidates = await prisma.timetableSlot.findMany({
    where: {
      collegeId,
      termId,
      published: true,
      dayOfWeek: input.dayOfWeek,
      ...(excludeSlotId ? { id: { not: excludeSlotId } } : {}),
      OR: [
        { sectionId: input.sectionId },
        ...(input.facultyId ? [{ facultyId: input.facultyId }] : []),
        ...(input.room ? [{ room: input.room }] : []),
      ],
    },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      dayOfWeek: true,
      room: true,
      sectionId: true,
      facultyId: true,
      title: true,
      subject: { select: { name: true } },
      section: { select: { name: true } },
    },
    orderBy: { startTime: 'asc' },
  })
  for (const c of candidates) {
    if (!timesOverlap(input.startTime, input.endTime, c.startTime, c.endTime)) continue
    const kind: SlotConflict['kind'] =
      c.sectionId === input.sectionId
        ? 'section'
        : input.facultyId !== null && c.facultyId === input.facultyId
          ? 'faculty'
          : 'room'
    return {
      slotId: c.id,
      kind,
      subjectName: c.subject?.name ?? null,
      title: c.title,
      sectionName: c.section.name,
      dayOfWeek: c.dayOfWeek,
      startTime: c.startTime,
      endTime: c.endTime,
      room: c.room,
    }
  }
  return null
}

/** True when an attendance session was already held for this slot's
 * lecture — i.e. a session in the same term for the same subject +
 * section whose heldAt falls on the slot's weekday at the slot's
 * start time. UTC wall-clock throughout, matching faculty-data.ts
 * (dayOfWeekOf / timeOf): a lecture's date is the YYYY-MM-DD part of
 * its heldAt ISO string and its start time the HH:MM part. */
export async function slotHasHeldSession(slot: {
  collegeId: string
  termId: string
  subjectId: string | null
  sectionId: string
  dayOfWeek: number
  startTime: string
}): Promise<boolean> {
  if (!slot.subjectId) return false
  const sessions = await prisma.attendanceSession.findMany({
    where: {
      collegeId: slot.collegeId,
      termId: slot.termId,
      subjectId: slot.subjectId,
      sectionId: slot.sectionId,
      deletedAt: null,
    },
    select: { heldAt: true },
  })
  return sessions.some((s) => {
    const heldAt = s.heldAt
    const dow = (heldAt.getUTCDay() + 6) % 7
    const time = heldAt.toISOString().slice(11, 16)
    return dow === slot.dayOfWeek && time === slot.startTime
  })
}
