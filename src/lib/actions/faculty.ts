'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { requireRole } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { getCollegeSettings } from '@/lib/college-settings'
import { prisma } from '@/lib/prisma'
import {
  assignmentKey,
  canEditSession,
  dayOfWeekOf,
  editWindowEndsAt,
  findSessionForLecture,
  getClassRoster,
  getFacultyScope,
  heldAtFor,
  isSessionLocked,
} from '@/lib/faculty-data'
import type { AttendanceStatusValue } from '@/lib/attendance'

import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Faculty Server Actions (Phase 2, F1). Every action re-verifies the
// session and the caller's FacultyAssignment rows against the database
// — the client is never trusted. Every input goes through Zod. Every
// result is { ok, message } so the UI can show it as-is.
//
// Marking rules (spec F1):
// - A session may be marked only by the faculty member assigned to
//   that subject + section + term. HoD sees department sessions
//   view-only and may not mark for another faculty member.
// - Only ACTIVE-enrolled students appear on the sheet; records are
//   created only for them. A forged student id is refused.
// - Duplicate guard: same subject + section + date + start time as an
//   existing non-deleted session is refused.
// - Editing: only the marker, only inside the edit window
//   (attendanceEditWindowHours, default 48), reason required.
//   After the lock (attendanceLockHours, default 168) the sheet is
//   read-only — the lock is absolute, no admin override.
// - Attendance is never hard-deleted: sessions and their records are
//   soft-deleted together.

const statusEnum = z.enum(['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'])

const recordInputSchema = z.object({
  studentId: z.string().min(1),
  status: statusEnum,
})

function parseRecordsJson(
  raw: FormDataEntryValue | null,
): { studentId: string; status: AttendanceStatusValue }[] | null {
  if (typeof raw !== 'string') return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  const result = z.array(recordInputSchema).safeParse(parsed)
  return result.success ? result.data : null
}

// ---------------------------------------------------------------------------
// Create a session + all its records in one transaction.
// ---------------------------------------------------------------------------

const createSessionSchema = z.object({
  slotId: z.string().min(1).optional(),
  subjectId: z.string().min(1).optional(),
  sectionId: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Start time must be HH:MM.'),
})

export async function createAttendanceSession(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = createSessionSchema.safeParse({
      slotId: formData.get('slotId') ?? undefined,
      subjectId: formData.get('subjectId') ?? undefined,
      sectionId: formData.get('sectionId') ?? undefined,
      date: formData.get('date'),
      startTime: formData.get('startTime'),
    })
    if (!parsed.success) return { ok: false, message: 'That session looks incomplete.' }
    const records = parseRecordsJson(formData.get('records'))
    if (!records) return { ok: false, message: 'That attendance sheet looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }

    // Resolve the lecture: from a slot, or a manual subject + section.
    // Either way the caller must personally hold the assignment.
    let subjectId: string
    let sectionId: string
    let slotDayOfWeek: number | null = null
    if (parsed.data.slotId) {
      const slot = await prisma.timetableSlot.findFirst({
        where: { id: parsed.data.slotId, collegeId: scope.collegeId, termId: scope.term.id },
        select: { subjectId: true, sectionId: true, dayOfWeek: true },
      })
      if (!slot || !slot.subjectId) {
        return { ok: false, message: 'That lecture is not available to you.' }
      }
      subjectId = slot.subjectId
      sectionId = slot.sectionId
      slotDayOfWeek = slot.dayOfWeek
    } else if (parsed.data.subjectId && parsed.data.sectionId) {
      subjectId = parsed.data.subjectId
      sectionId = parsed.data.sectionId
    } else {
      return { ok: false, message: 'Pick a lecture or a class to mark.' }
    }
    if (!scope.ownKeys.includes(assignmentKey(subjectId, sectionId))) {
      return { ok: false, message: 'You are not assigned to this class.' }
    }

    const { date, startTime } = parsed.data
    const heldAt = heldAtFor(date, startTime)

    // A slot recurs on one weekday: the submitted date must fall on it.
    // The page resolves the date from the slot, but the server is the
    // one that decides — a forged date for another weekday is refused.
    if (slotDayOfWeek !== null && dayOfWeekOf(heldAt) !== slotDayOfWeek) {
      return { ok: false, message: "That date does not fall on this lecture's weekday." }
    }

    // Duplicate guard: one session per lecture. The schema has no
    // unique on sessions, so the action enforces it.
    const existing = await findSessionForLecture(scope, subjectId, sectionId, date, startTime)
    if (existing) return { ok: false, message: 'That lecture already has a session.' }

    const roster = await getClassRoster(scope, subjectId, sectionId)
    if (roster.length === 0) {
      return { ok: false, message: 'No students enrolled in this class yet.' }
    }
    const rosterIds = new Set(roster.map((s) => s.id))
    const seen = new Set<string>()
    for (const r of records) {
      if (!rosterIds.has(r.studentId) || seen.has(r.studentId)) {
        return {
          ok: false,
          message: 'One of the students on the sheet is not enrolled in this class.',
        }
      }
      seen.add(r.studentId)
    }
    // The sheet lists every enrolled student PRESENT by default, so a
    // missing row is a PRESENT, not a hole — fill them in server-side
    // rather than refusing a sheet the client built correctly.
    const byStudent = new Map(records.map((r) => [r.studentId, r.status]))
    const finalRecords = roster.map((s) => ({
      studentId: s.id,
      status: byStudent.get(s.id) ?? ('PRESENT' as AttendanceStatusValue),
    }))

    const counts = { present: 0, absent: 0, late: 0, excused: 0 }
    for (const r of finalRecords) {
      if (r.status === 'PRESENT') counts.present += 1
      else if (r.status === 'ABSENT') counts.absent += 1
      else if (r.status === 'LATE') counts.late += 1
      else counts.excused += 1
    }

    const session = await prisma.$transaction(async (tx) => {
      // Re-check inside the transaction: two concurrent submits can
      // both pass the pre-check above, and only the first may create.
      // The sentinel is mapped back to the duplicate message below.
      const dayStart = new Date(`${date}T00:00:00.000Z`)
      const dayEnd = new Date(dayStart.getTime() + 86400000)
      const dup = await tx.attendanceSession.findFirst({
        where: {
          collegeId: scope.collegeId,
          subjectId,
          sectionId,
          termId: scope.term.id,
          deletedAt: null,
          heldAt: { gte: dayStart, lt: dayEnd },
        },
        select: { heldAt: true },
      })
      if (dup && dup.heldAt.toISOString().slice(11, 16) === startTime) {
        throw new Error('DUPLICATE_SESSION')
      }
      const created = await tx.attendanceSession.create({
        data: {
          collegeId: scope.collegeId,
          subjectId,
          sectionId,
          termId: scope.term.id,
          markedById: ctx.user.id,
          heldAt,
        },
        select: { id: true },
      })
      await tx.attendanceRecord.createMany({
        data: finalRecords.map((r) => ({
          collegeId: scope.collegeId,
          sessionId: created.id,
          studentId: r.studentId,
          status: r.status,
          markedById: ctx.user.id,
        })),
      })
      return created
    })

    await bestEffort('ATTENDANCE_MARKED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        action: 'ATTENDANCE_MARKED',
        entityType: 'AttendanceSession',
        entityId: session.id,
        newValue: {
          sessionId: session.id,
          subjectId,
          sectionId,
          heldAt: heldAt.toISOString(),
          counts,
        },
      }),
    )

    revalidatePath('/faculty')
    revalidatePath('/faculty/attendance')
    const total = finalRecords.length
    return {
      ok: true,
      message: `Attendance marked for ${total} student${total === 1 ? '' : 's'}.`,
    }
  } catch (error) {
    // The in-transaction duplicate re-check (above): the lecture
    // already has a session — a refusal, not a failure, so no error log.
    if (error instanceof Error && error.message === 'DUPLICATE_SESSION') {
      return { ok: false, message: 'That lecture already has a session.' }
    }
    console.error('createAttendanceSession failed:', error)
    return { ok: false, message: 'Could not save the attendance — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Edit records inside the window, one audit entry per changed record.
// ---------------------------------------------------------------------------

const editInputSchema = z.object({
  recordId: z.string().min(1),
  status: statusEnum,
  reason: z.string().trim().min(3, 'Give a reason for the change (at least 3 characters).'),
})

export async function editAttendanceRecords(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    let parsedEdits: unknown
    try {
      parsedEdits = JSON.parse(String(formData.get('edits') ?? ''))
    } catch {
      return { ok: false, message: 'Those changes look incomplete.' }
    }
    const result = z.array(editInputSchema).min(1).safeParse(parsedEdits)
    if (!result.success) {
      return { ok: false, message: 'Give a reason for each change (at least 3 characters).' }
    }
    // The same record twice in one request would write two
    // ATTENDANCE_EDITED entries, the second with a stale previousValue
    // — keep the first edit per record and drop the rest.
    const seen = new Set<string>()
    const edits = result.data.filter((e) => {
      if (seen.has(e.recordId)) return false
      seen.add(e.recordId)
      return true
    })

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const settings = await getCollegeSettings(scope.collegeId)
    const now = new Date()

    // Validate every edit before writing any of them: the record must
    // exist, belong to a session in the caller's scope, and be editable
    // by this caller right now.
    const loaded: {
      recordId: string
      sessionId: string
      studentId: string
      previousStatus: AttendanceStatusValue
      status: AttendanceStatusValue
      reason: string
    }[] = []
    for (const edit of edits) {
      const record = await prisma.attendanceRecord.findFirst({
        where: { id: edit.recordId, collegeId: scope.collegeId, deletedAt: null },
        select: {
          id: true,
          status: true,
          studentId: true,
          session: {
            select: {
              id: true,
              heldAt: true,
              subjectId: true,
              sectionId: true,
              termId: true,
              markedById: true,
              deletedAt: true,
            },
          },
        },
      })
      if (!record || !record.session || record.session.deletedAt) {
        return { ok: false, message: 'That record is not available to you.' }
      }
      const session = record.session
      if (
        session.termId !== scope.term.id ||
        !scope.assignments.some(
          (a) => a.subjectId === session.subjectId && a.sectionId === session.sectionId,
        )
      ) {
        return { ok: false, message: 'That record is not available to you.' }
      }
      if (session.markedById !== ctx.user.id) {
        return {
          ok: false,
          message: 'Only the faculty member who marked this session can edit it.',
        }
      }
      if (isSessionLocked(session.heldAt, settings, now)) {
        return {
          ok: false,
          message: 'This session is locked — attendance can no longer be changed.',
        }
      }
      if (now >= editWindowEndsAt(session.heldAt, settings)) {
        return { ok: false, message: 'The edit window for this session has closed.' }
      }
      if (record.status === edit.status) continue
      loaded.push({
        recordId: record.id,
        sessionId: session.id,
        studentId: record.studentId,
        previousStatus: record.status as AttendanceStatusValue,
        status: edit.status,
        reason: edit.reason,
      })
    }
    if (loaded.length === 0) return { ok: false, message: 'No changes to save.' }

    await prisma.$transaction(
      loaded.map((e) =>
        prisma.attendanceRecord.update({
          // The deletedAt guard closes the TOCTOU gap: a session
          // soft-deleted after validation must not have its records
          // edited. No match throws P2025, so the whole transaction
          // rolls back instead of writing a false audit entry.
          where: { id: e.recordId, deletedAt: null },
          data: { status: e.status },
        }),
      ),
    )

    // One audit entry per changed record, after the write has landed.
    // The reason is stored with the previous value, per the spec.
    for (const e of loaded) {
      await bestEffort('ATTENDANCE_EDITED audit', () =>
        writeAudit({
          collegeId: scope.collegeId,
          actorId: ctx.user.id,
          action: 'ATTENDANCE_EDITED',
          entityType: 'AttendanceRecord',
          entityId: e.recordId,
          previousValue: { status: e.previousStatus, reason: e.reason },
          newValue: { status: e.status },
        }),
      )
    }

    const sessionId = loaded[0].sessionId
    revalidatePath(`/faculty/attendance/${sessionId}`)
    revalidatePath('/faculty/attendance')
    revalidatePath('/faculty')
    return {
      ok: true,
      message:
        loaded.length === 1
          ? 'Attendance updated.'
          : `Attendance updated for ${loaded.length} students.`,
    }
  } catch (error) {
    console.error('editAttendanceRecords failed:', error)
    return { ok: false, message: 'Could not save the changes — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Soft-delete a session (and its records) — never hard-deleted.
// ---------------------------------------------------------------------------

const deleteSessionSchema = z.object({ sessionId: z.string().min(1) })

export async function deleteAttendanceSession(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = deleteSessionSchema.safeParse({ sessionId: formData.get('sessionId') })
    if (!parsed.success) return { ok: false, message: 'That session looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const settings = await getCollegeSettings(scope.collegeId)
    const now = new Date()

    const session = await prisma.attendanceSession.findFirst({
      where: {
        id: parsed.data.sessionId,
        collegeId: scope.collegeId,
        termId: scope.term.id,
        deletedAt: null,
      },
      select: {
        id: true,
        heldAt: true,
        subjectId: true,
        sectionId: true,
        markedById: true,
        records: {
          where: { deletedAt: null },
          select: { status: true },
        },
      },
    })
    if (!session) return { ok: false, message: 'That session is not available to you.' }
    if (
      !scope.assignments.some(
        (a) => a.subjectId === session.subjectId && a.sectionId === session.sectionId,
      )
    ) {
      return { ok: false, message: 'That session is not available to you.' }
    }
    // Deleting follows the same rule as editing: only the marker,
    // only inside the window. After the lock, history is history.
    if (!canEditSession(session.markedById, ctx.user.id, session.heldAt, settings, now)) {
      if (session.markedById !== ctx.user.id) {
        return {
          ok: false,
          message: 'Only the faculty member who marked this session can delete it.',
        }
      }
      if (isSessionLocked(session.heldAt, settings, now)) {
        return {
          ok: false,
          message: 'This session is locked — attendance can no longer be changed.',
        }
      }
      return { ok: false, message: 'The edit window for this session has closed.' }
    }

    const counts = { present: 0, absent: 0, late: 0, excused: 0 }
    for (const r of session.records) {
      if (r.status === 'PRESENT') counts.present += 1
      else if (r.status === 'ABSENT') counts.absent += 1
      else if (r.status === 'LATE') counts.late += 1
      else counts.excused += 1
    }

    await prisma.$transaction([
      prisma.attendanceSession.update({
        where: { id: session.id },
        data: { deletedAt: now },
      }),
      prisma.attendanceRecord.updateMany({
        where: { sessionId: session.id, deletedAt: null },
        data: { deletedAt: now },
      }),
    ])

    await bestEffort('ATTENDANCE_SESSION_DELETED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        action: 'ATTENDANCE_SESSION_DELETED',
        entityType: 'AttendanceSession',
        entityId: session.id,
        previousValue: {
          counts,
          subjectId: session.subjectId,
          sectionId: session.sectionId,
          heldAt: session.heldAt.toISOString(),
        },
        newValue: { deletedAt: now.toISOString() },
      }),
    )

    revalidatePath('/faculty')
    revalidatePath('/faculty/attendance')
    return { ok: true, message: 'Session deleted.' }
  } catch (error) {
    console.error('deleteAttendanceSession failed:', error)
    return { ok: false, message: 'Could not delete the session — try again.' }
  }
}
