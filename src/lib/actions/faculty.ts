'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { requireRole, impersonationMarker } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { getCollegeSettings } from '@/lib/college-settings'
import { prisma } from '@/lib/prisma'
import { notify, notifyScope, type NotifyScopeTarget } from '@/lib/notifications'
import {
  assignmentFileKeyPrefix,
  deleteBlobBestEffort,
  FILE_LIMITS,
  getFileStorage,
  noteTypeFromMime,
  StorageNotConfiguredError,
  validateUploadContent,
} from '@/lib/files/storage'
import { checkCollegeStorageQuota } from '@/lib/files/quota'
import { readOnlyError } from '@/lib/subscription'
import { scanUploadedFile } from '@/lib/files/scan'
import { fileFrom } from '@/lib/form-data'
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
//
// Notes + announcements (spec F3):
// - A note may be published only for the caller's own assigned subject
//   + section (ownKeys — an HoD who does not teach the class may not
//   publish notes for it). Visibility SECTION / SUBJECT / COLLEGE /
//   PRIVATE, same validation, quota and UNSCANNED labelling as the
//   student upload. Delete by the owner or a college admin only.
// - Announcements: faculty post to a class (SECTION, one of their
//   sections) or a subject (SUBJECT, one of their subjects); HoD may
//   also post to their department (DEPARTMENT) and pin; admins post to
//   the whole college (COLLEGE) and may pin. Recipients resolve only
//   through notifyScope() — never inline. Announcements are
//   soft-deleted; the notifications they generated stay.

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
    const roError = await readOnlyError(scope.collegeId)
    if (roError) return { ok: false, message: roError }

    // Resolve the lecture: from a slot, or a manual subject + section.
    // Either way the caller must personally hold the assignment.
    let subjectId: string
    let sectionId: string
    let slotDayOfWeek: number | null = null
    if (parsed.data.slotId) {
      const slot = await prisma.timetableSlot.findFirst({
        where: { id: parsed.data.slotId, collegeId: scope.collegeId, termId: scope.term.id },
        select: { subjectId: true, sectionId: true, dayOfWeek: true, published: true },
      })
      if (!slot || !slot.subjectId) {
        return { ok: false, message: 'That lecture is not available to you.' }
      }
      // An unpublished slot is a cancelled lecture. The page hides
      // it and the ?slotId= loader refuses it, but the server is the
      // one that decides — a forged slot id cannot mark one.
      if (!slot.published) {
        return { ok: false, message: 'That lecture was cancelled.' }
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
        impersonation: impersonationMarker(ctx),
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
          impersonation: impersonationMarker(ctx),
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
        impersonation: impersonationMarker(ctx),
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

// ---------------------------------------------------------------------------
// Assignments (Phase 2, F2) — create / edit / publish / close / grade /
// release. The same scope rules as F1: every write needs the exact
// (subject, section) pair in the caller's ownKeys. HoD sees department
// assignments view-only and may export marks, but may not create,
// edit, grade, publish, close or release for another faculty member.
// ---------------------------------------------------------------------------

const GRADE_LETTERS = ['O', 'A+', 'A', 'B', 'C', 'D', 'E', 'P', 'F'] as const

/** `datetime-local` value ("YYYY-MM-DDTHH:MM") as a UTC wall-clock
 * Date — the same convention as F1's heldAtFor and the seed's due
 * dates, so a 23:59 deadline stays 23:59 wherever the server runs. */
function parseDueDate(value: unknown): Date | null {
  if (typeof value !== 'string') return null
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const d = new Date(`${value}:00.000Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Total-marks field: empty means "grade by letter only", otherwise a
 * whole number from 1 to 10000. Returns 'invalid' for a bad value so
 * the caller can refuse with a clear message. */
function parseTotalMarks(raw: FormDataEntryValue | null): number | null | 'invalid' {
  if (raw === null || raw === '') return null
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 10000) return 'invalid'
  return n
}

function parseCheckbox(raw: FormDataEntryValue | null): boolean {
  return raw === 'on'
}

/** ACTIVE-enrolled student ids for one class — the recipients of
 * publish / due-date notifications. */
async function enrolledStudentIds(
  collegeId: string,
  termId: string,
  subjectId: string,
  sectionId: string | null,
): Promise<string[]> {
  const rows = await prisma.enrolment.findMany({
    where: {
      collegeId,
      termId,
      subjectId,
      ...(sectionId ? { sectionId } : {}),
      status: 'ACTIVE',
    },
    select: { studentId: true },
  })
  return rows.map((r) => r.studentId)
}

/** The assignment a write action is about, with the caller's write
 * permission already decided. Returns the row or the refusal message
 * — the caller never trusts the id alone. */
async function loadAssignmentForWrite(
  scope: { collegeId: string; term: { id: string }; ownKeys: string[] },
  assignmentId: string,
): Promise<
  { assignment: NonNullable<Awaited<ReturnType<typeof loadAssignmentRow>>> } | { error: string }
> {
  const assignment = await loadAssignmentRow(scope.collegeId, scope.term.id, assignmentId)
  if (!assignment) return { error: 'That assignment is not available to you.' }
  if (!scope.ownKeys.includes(assignmentKey(assignment.subjectId, assignment.sectionId ?? ''))) {
    return { error: 'That assignment is not one of yours.' }
  }
  return { assignment }
}

async function loadAssignmentRow(collegeId: string, termId: string, assignmentId: string) {
  return prisma.assignment.findFirst({
    where: { id: assignmentId, collegeId, termId, deletedAt: null },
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
    },
  })
}

/** Upload one attached file to Blob and return its storage key. The
 * File row is created by the caller inside its transaction — a failed
 * transaction leaves only an orphaned blob, never an orphaned row
 * (the Phase 1 pattern). Returns the key or the refusal message. */
async function uploadAssignmentFile(
  scope: { collegeId: string },
  assignmentId: string,
  file: File,
  ownerId: string,
): Promise<{ key: string } | { error: string }> {
  const fileError = await validateUploadContent(file, FILE_LIMITS.noteMimeTypes)
  if (fileError) return { error: fileError }
  const quotaError = await checkCollegeStorageQuota(scope.collegeId, file.size)
  if (quotaError) return { error: quotaError }
  const storage = getFileStorage()
  try {
    const ref = await storage.upload({
      collegeId: scope.collegeId,
      ownerId,
      kind: 'assignments',
      assignmentId,
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      file,
    })
    return { key: ref.key }
  } catch (error) {
    if (error instanceof StorageNotConfiguredError) {
      return {
        error:
          'File upload is not available yet — the college has not set up file storage. The assignment was not saved.',
      }
    }
    return { error: 'File upload failed — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Create an assignment (saved as DRAFT).
// ---------------------------------------------------------------------------

const createAssignmentSchema = z.object({
  title: z.string().trim().min(1, 'Give the assignment a title.').max(200),
  description: z.string().trim().min(1, 'Give the assignment a description.').max(5000),
  subjectId: z.string().min(1),
  sectionId: z.string().min(1),
  rubric: z.string().trim().max(5000).optional(),
})

export async function createAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = createAssignmentSchema.safeParse({
      title: formData.get('title'),
      description: formData.get('description'),
      subjectId: formData.get('subjectId'),
      sectionId: formData.get('sectionId'),
      rubric: formData.get('rubric') ?? undefined,
    })
    if (!parsed.success)
      return { ok: false, message: 'Check the assignment details and try again.' }
    const dueDate = parseDueDate(formData.get('dueDate'))
    if (!dueDate) return { ok: false, message: 'Pick a due date for the assignment.' }
    const totalMarks = parseTotalMarks(formData.get('totalMarks'))
    if (totalMarks === 'invalid') {
      return { ok: false, message: 'Total marks must be a whole number from 1 to 10000, or empty.' }
    }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    if (!scope.ownKeys.includes(assignmentKey(parsed.data.subjectId, parsed.data.sectionId))) {
      return { ok: false, message: 'You are not assigned to this class.' }
    }

    // The id is minted up front so the attached file's storage key can
    // carry it (the key IS the assignment linkage — see StorageKind).
    const assignmentId = crypto.randomUUID()
    const file = fileFrom(formData, 'file')
    let fileRef: { key: string; fileName: string; mimeType: string; sizeBytes: number } | null =
      null
    if (file) {
      const uploaded = await uploadAssignmentFile(scope, assignmentId, file, ctx.user.id)
      if ('error' in uploaded) return { ok: false, message: uploaded.error }
      fileRef = {
        key: uploaded.key,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.assignment.create({
        data: {
          id: assignmentId,
          collegeId: scope.collegeId,
          subjectId: parsed.data.subjectId,
          sectionId: parsed.data.sectionId,
          termId: scope.term.id,
          title: parsed.data.title,
          description: parsed.data.description,
          dueDate,
          totalMarks,
          rubric: parsed.data.rubric ? parsed.data.rubric : null,
          allowLate: parseCheckbox(formData.get('allowLate')),
          resubmissionAllowed: parseCheckbox(formData.get('resubmissionAllowed')),
          status: 'DRAFT',
          createdById: ctx.user.id,
        },
      })
      if (fileRef) {
        await tx.file.create({
          data: {
            collegeId: scope.collegeId,
            ownerId: ctx.user.id,
            storageKey: fileRef.key,
            fileName: fileRef.fileName,
            mimeType: fileRef.mimeType,
            sizeBytes: fileRef.sizeBytes,
            visibility: 'SECTION',
            subjectId: parsed.data.subjectId,
            sectionId: parsed.data.sectionId,
          },
        })
      }
    })

    await bestEffort('ASSIGNMENT_CREATED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ASSIGNMENT_CREATED',
        entityType: 'Assignment',
        entityId: assignmentId,
        newValue: {
          title: parsed.data.title,
          subjectId: parsed.data.subjectId,
          sectionId: parsed.data.sectionId,
          dueDate: dueDate.toISOString(),
          totalMarks,
        },
      }),
    )

    revalidatePath('/faculty/assignments')
    revalidatePath('/faculty')
    return { ok: true, message: 'Assignment saved as a draft.' }
  } catch (error) {
    console.error('createAssignment failed:', error)
    return { ok: false, message: 'Could not save the assignment — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Edit an assignment. Drafts may change anything (still only within
// the caller's own classes); published assignments freeze title,
// subject, section and total marks — only the description, due date
// and attached files may change.
// ---------------------------------------------------------------------------

const updateAssignmentSchema = z.object({
  assignmentId: z.string().min(1),
  title: z.string().trim().min(1, 'Give the assignment a title.').max(200),
  description: z.string().trim().min(1, 'Give the assignment a description.').max(5000),
  subjectId: z.string().min(1),
  sectionId: z.string().min(1),
  rubric: z.string().trim().max(5000).optional(),
})

export async function updateAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = updateAssignmentSchema.safeParse({
      assignmentId: formData.get('assignmentId'),
      title: formData.get('title'),
      description: formData.get('description'),
      subjectId: formData.get('subjectId'),
      sectionId: formData.get('sectionId'),
      rubric: formData.get('rubric') ?? undefined,
    })
    if (!parsed.success)
      return { ok: false, message: 'Check the assignment details and try again.' }
    const dueDate = parseDueDate(formData.get('dueDate'))
    if (!dueDate) return { ok: false, message: 'Pick a due date for the assignment.' }
    const totalMarks = parseTotalMarks(formData.get('totalMarks'))
    if (totalMarks === 'invalid') {
      return { ok: false, message: 'Total marks must be a whole number from 1 to 10000, or empty.' }
    }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const loaded = await loadAssignmentForWrite(scope, parsed.data.assignmentId)
    if ('error' in loaded) return { ok: false, message: loaded.error }
    const assignment = loaded.assignment
    const isDraft = assignment.status === 'DRAFT'

    // A published (or closed) assignment freezes title, subject,
    // section and total marks. The form does not send them, but a
    // forged request must not silently change them either.
    if (
      !isDraft &&
      (parsed.data.title !== assignment.title ||
        parsed.data.subjectId !== assignment.subjectId ||
        parsed.data.sectionId !== (assignment.sectionId ?? '') ||
        totalMarks !== assignment.totalMarks ||
        (parsed.data.rubric ?? '') !== (assignment.rubric ?? ''))
    ) {
      return {
        ok: false,
        message: 'That assignment is published — only the description and due date can be changed.',
      }
    }
    if (
      !isDraft &&
      (parseCheckbox(formData.get('allowLate')) !== assignment.allowLate ||
        parseCheckbox(formData.get('resubmissionAllowed')) !== assignment.resubmissionAllowed)
    ) {
      return {
        ok: false,
        message: 'That assignment is published — only the description and due date can be changed.',
      }
    }

    // The new (subject, section) pair must be one of the caller's own
    // classes. loadAssignmentForWrite checked only the assignment's
    // current pair — a draft may move, so a forged request could
    // otherwise move it into another faculty member's class. For a
    // published assignment the frozen-field check above already pins
    // the pair to its stored value; the check is harmless there.
    if (!scope.ownKeys.includes(assignmentKey(parsed.data.subjectId, parsed.data.sectionId))) {
      return { ok: false, message: 'You are not assigned to this class.' }
    }

    const next = {
      title: parsed.data.title,
      description: parsed.data.description,
      subjectId: parsed.data.subjectId,
      sectionId: parsed.data.sectionId,
      dueDate,
      totalMarks,
      rubric: parsed.data.rubric ? parsed.data.rubric : null,
      allowLate: parseCheckbox(formData.get('allowLate')),
      resubmissionAllowed: parseCheckbox(formData.get('resubmissionAllowed')),
    }
    // For a published assignment only the description, due date and
    // files change — the frozen fields keep their stored values even
    // if the form sent them.
    const updateData = isDraft
      ? next
      : {
          description: next.description,
          dueDate: next.dueDate,
        }

    const file = fileFrom(formData, 'file')
    let fileRef: { key: string; fileName: string; mimeType: string; sizeBytes: number } | null =
      null
    if (file) {
      const uploaded = await uploadAssignmentFile(scope, assignment.id, file, ctx.user.id)
      if ('error' in uploaded) return { ok: false, message: uploaded.error }
      fileRef = {
        key: uploaded.key,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      }
    }

    const dueDateChanged = dueDate.getTime() !== assignment.dueDate.getTime()
    await prisma.$transaction(async (tx) => {
      await tx.assignment.update({
        where: { id: assignment.id },
        data: updateData,
      })
      if (fileRef) {
        await tx.file.create({
          data: {
            collegeId: scope.collegeId,
            ownerId: ctx.user.id,
            storageKey: fileRef.key,
            fileName: fileRef.fileName,
            mimeType: fileRef.mimeType,
            sizeBytes: fileRef.sizeBytes,
            visibility: 'SECTION',
            subjectId: assignment.subjectId,
            sectionId: assignment.sectionId,
          },
        })
      }
    })

    // A due-date change on a published assignment tells every enrolled
    // student — the deadline they see has moved.
    if (!isDraft && dueDateChanged) {
      const studentIds = await enrolledStudentIds(
        scope.collegeId,
        scope.term.id,
        assignment.subjectId,
        assignment.sectionId,
      )
      for (const studentId of studentIds) {
        await bestEffort('due-date notification', () =>
          notify({
            collegeId: scope.collegeId,
            userId: studentId,
            title: `Due date changed: ${assignment.title}`,
            body: `The due date is now ${dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
            type: 'ASSIGNMENT',
            relatedId: assignment.id,
            event: 'assignmentPosted',
          }),
        )
      }
    }

    await bestEffort('ASSIGNMENT_UPDATED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ASSIGNMENT_UPDATED',
        entityType: 'Assignment',
        entityId: assignment.id,
        previousValue: {
          title: assignment.title,
          description: assignment.description,
          dueDate: assignment.dueDate.toISOString(),
          totalMarks: assignment.totalMarks,
        },
        newValue: {
          title: isDraft ? next.title : assignment.title,
          description: updateData.description,
          dueDate: updateData.dueDate.toISOString(),
          totalMarks: isDraft ? next.totalMarks : assignment.totalMarks,
          fileAdded: fileRef ? fileRef.fileName : undefined,
        },
      }),
    )

    revalidatePath('/faculty/assignments')
    revalidatePath(`/faculty/assignments/${assignment.id}/edit`)
    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    revalidatePath('/assignments')
    return { ok: true, message: 'Assignment updated.' }
  } catch (error) {
    console.error('updateAssignment failed:', error)
    return { ok: false, message: 'Could not save the assignment — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Remove one attached file from an assignment.
// ---------------------------------------------------------------------------

const removeFileSchema = z.object({
  assignmentId: z.string().min(1),
  fileId: z.string().min(1),
})

export async function removeAssignmentFile(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = removeFileSchema.safeParse({
      assignmentId: formData.get('assignmentId'),
      fileId: formData.get('fileId'),
    })
    if (!parsed.success) return { ok: false, message: 'That file looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const loaded = await loadAssignmentForWrite(scope, parsed.data.assignmentId)
    if ('error' in loaded) return { ok: false, message: loaded.error }
    const assignment = loaded.assignment

    const file = await prisma.file.findFirst({
      where: { id: parsed.data.fileId, collegeId: scope.collegeId, deletedAt: null },
      select: { id: true, fileName: true, storageKey: true },
    })
    // The storage-key prefix is the linkage: only a file attached to
    // THIS assignment may be removed through it.
    if (
      !file ||
      !file.storageKey.startsWith(assignmentFileKeyPrefix(scope.collegeId, assignment.id))
    ) {
      return { ok: false, message: 'That file is not attached to this assignment.' }
    }

    await prisma.file.update({ where: { id: file.id }, data: { deletedAt: new Date() } })
    await deleteBlobBestEffort(getFileStorage(), file.storageKey)

    await bestEffort('ASSIGNMENT_UPDATED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ASSIGNMENT_UPDATED',
        entityType: 'Assignment',
        entityId: assignment.id,
        newValue: { removedFile: file.fileName },
      }),
    )

    revalidatePath(`/faculty/assignments/${assignment.id}/edit`)
    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    return { ok: true, message: 'File removed.' }
  } catch (error) {
    console.error('removeAssignmentFile failed:', error)
    return { ok: false, message: 'Could not remove the file — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Publish: DRAFT → PUBLISHED, notifying every enrolled student.
// ---------------------------------------------------------------------------

const publishSchema = z.object({ assignmentId: z.string().min(1) })

export async function publishAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = publishSchema.safeParse({ assignmentId: formData.get('assignmentId') })
    if (!parsed.success) return { ok: false, message: 'That assignment looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const loaded = await loadAssignmentForWrite(scope, parsed.data.assignmentId)
    if ('error' in loaded) return { ok: false, message: loaded.error }
    const assignment = loaded.assignment
    if (assignment.status !== 'DRAFT') {
      return {
        ok: false,
        message:
          assignment.status === 'PUBLISHED'
            ? 'That assignment is already published.'
            : 'That assignment is closed.',
      }
    }
    // The spec's error state: publishing needs a due date and a
    // subject. Both are required at create, so this is a re-check —
    // a row that somehow lacks them must never go live.
    if (!assignment.dueDate || !assignment.subjectId) {
      return {
        ok: false,
        message: 'Give the assignment a due date and a subject before publishing.',
      }
    }

    await prisma.assignment.update({
      where: { id: assignment.id },
      data: { status: 'PUBLISHED' },
    })

    const studentIds = await enrolledStudentIds(
      scope.collegeId,
      scope.term.id,
      assignment.subjectId,
      assignment.sectionId,
    )
    for (const studentId of studentIds) {
      await bestEffort('publish notification', () =>
        notify({
          collegeId: scope.collegeId,
          userId: studentId,
          title: `New assignment: ${assignment.title}`,
          body: `Due ${assignment.dueDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.`,
          type: 'ASSIGNMENT',
          relatedId: assignment.id,
          event: 'assignmentPosted',
        }),
      )
    }

    await bestEffort('ASSIGNMENT_PUBLISHED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ASSIGNMENT_PUBLISHED',
        entityType: 'Assignment',
        entityId: assignment.id,
        newValue: {
          title: assignment.title,
          subjectId: assignment.subjectId,
          sectionId: assignment.sectionId,
          dueDate: assignment.dueDate.toISOString(),
        },
      }),
    )

    revalidatePath('/faculty/assignments')
    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    revalidatePath('/assignments')
    return { ok: true, message: 'Assignment published — enrolled students have been notified.' }
  } catch (error) {
    console.error('publishAssignment failed:', error)
    return { ok: false, message: 'Could not publish the assignment — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Close: PUBLISHED → CLOSED (no new submissions; grading continues).
// ---------------------------------------------------------------------------

const closeSchema = z.object({ assignmentId: z.string().min(1) })

export async function closeAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = closeSchema.safeParse({ assignmentId: formData.get('assignmentId') })
    if (!parsed.success) return { ok: false, message: 'That assignment looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const loaded = await loadAssignmentForWrite(scope, parsed.data.assignmentId)
    if ('error' in loaded) return { ok: false, message: loaded.error }
    const assignment = loaded.assignment
    if (assignment.status !== 'PUBLISHED') {
      return {
        ok: false,
        message:
          assignment.status === 'DRAFT'
            ? 'That assignment is still a draft — publish it before closing it.'
            : 'That assignment is already closed.',
      }
    }

    await prisma.assignment.update({
      where: { id: assignment.id },
      data: { status: 'CLOSED' },
    })

    await bestEffort('ASSIGNMENT_CLOSED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ASSIGNMENT_CLOSED',
        entityType: 'Assignment',
        entityId: assignment.id,
        newValue: {
          title: assignment.title,
          subjectId: assignment.subjectId,
          sectionId: assignment.sectionId,
          dueDate: assignment.dueDate.toISOString(),
        },
      }),
    )

    revalidatePath('/faculty/assignments')
    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    revalidatePath('/assignments')
    return { ok: true, message: 'Assignment closed — no new submissions.' }
  } catch (error) {
    console.error('closeAssignment failed:', error)
    return { ok: false, message: 'Could not close the assignment — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Grade one submission: marks + letter + feedback. One grade per
// submission (@@unique([submissionId])) — an unreleased grade is
// updated in place, a released grade is a correction (GRADE_CORRECTED,
// never a silent overwrite), and a grade soft-deleted by a
// resubmission is resurrected with the new marks (the old marks were
// for the superseded file).
// ---------------------------------------------------------------------------

const saveGradeSchema = z.object({
  submissionId: z.string().min(1),
  marks: z.string().trim().optional(),
  gradeLetter: z.string().trim().optional(),
  feedback: z.string().trim().max(2000).optional(),
})

export async function saveGrade(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = saveGradeSchema.safeParse({
      submissionId: formData.get('submissionId'),
      marks: formData.get('marks') ?? undefined,
      gradeLetter: formData.get('gradeLetter') ?? undefined,
      feedback: formData.get('feedback') ?? undefined,
    })
    if (!parsed.success) return { ok: false, message: 'Check the grade and try again.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }

    const submission = await prisma.submission.findFirst({
      where: { id: parsed.data.submissionId, collegeId: scope.collegeId, deletedAt: null },
      select: {
        id: true,
        studentId: true,
        assignment: {
          select: {
            id: true,
            title: true,
            subjectId: true,
            sectionId: true,
            termId: true,
            totalMarks: true,
            status: true,
          },
        },
        grade: {
          select: {
            id: true,
            marks: true,
            totalMarks: true,
            gradeLetter: true,
            feedback: true,
            released: true,
            deletedAt: true,
          },
        },
      },
    })
    if (!submission || !submission.assignment) {
      return { ok: false, message: 'That submission is not available to you.' }
    }
    const assignment = submission.assignment
    if (assignment.termId !== scope.term.id) {
      return { ok: false, message: 'That submission is not available to you.' }
    }
    if (!scope.ownKeys.includes(assignmentKey(assignment.subjectId, assignment.sectionId ?? ''))) {
      return { ok: false, message: 'That submission is not one of yours.' }
    }
    // The student must still be enrolled in the class.
    const enrolment = await prisma.enrolment.findFirst({
      where: {
        collegeId: scope.collegeId,
        studentId: submission.studentId,
        subjectId: assignment.subjectId,
        ...(assignment.sectionId ? { sectionId: assignment.sectionId } : {}),
        termId: scope.term.id,
        status: 'ACTIVE',
      },
      select: { id: true },
    })
    if (!enrolment) {
      return { ok: false, message: 'That student is not enrolled in this class.' }
    }

    // Marks and letter, validated against the assignment.
    const marksRaw =
      parsed.data.marks === undefined || parsed.data.marks === '' ? null : parsed.data.marks
    let marks: number | null = null
    if (marksRaw !== null) {
      const n = Number(marksRaw)
      if (!Number.isFinite(n) || n < 0) {
        return { ok: false, message: 'Marks must be zero or more.' }
      }
      if (assignment.totalMarks === null) {
        return {
          ok: false,
          message: 'This assignment has no total marks — grade it with a letter instead.',
        }
      }
      if (n > assignment.totalMarks) {
        return {
          ok: false,
          message: `Marks cannot be more than the total (${assignment.totalMarks}).`,
        }
      }
      marks = n
    }
    const letterRaw = parsed.data.gradeLetter ? parsed.data.gradeLetter.toUpperCase() : null
    if (letterRaw !== null && !(GRADE_LETTERS as readonly string[]).includes(letterRaw)) {
      return { ok: false, message: 'Pick a letter grade from O, A+, A, B, C, D, E, P or F.' }
    }
    const feedback = parsed.data.feedback ? parsed.data.feedback : null
    if (marks === null && letterRaw === null) {
      return { ok: false, message: 'Give marks or a letter grade.' }
    }

    const existing = submission.grade
    const isCorrection = Boolean(existing && !existing.deletedAt && existing.released)

    const grade = await prisma.grade.upsert({
      where: { submissionId: submission.id },
      update: {
        marks,
        totalMarks: assignment.totalMarks,
        gradeLetter: letterRaw,
        feedback,
        gradedById: ctx.user.id,
        // A grade soft-deleted by a resubmission comes back with the
        // new marks — the old marks were for the superseded file.
        // `released` is deliberately untouched: a correction stays
        // released, an unreleased grade stays unreleased.
        deletedAt: null,
      },
      create: {
        collegeId: scope.collegeId,
        submissionId: submission.id,
        marks,
        totalMarks: assignment.totalMarks,
        gradeLetter: letterRaw,
        feedback,
        released: false,
        gradedById: ctx.user.id,
      },
    })

    await bestEffort(isCorrection ? 'GRADE_CORRECTED audit' : 'GRADE_SAVED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: isCorrection ? 'GRADE_CORRECTED' : 'GRADE_SAVED',
        entityType: 'Grade',
        entityId: grade.id,
        previousValue:
          existing && !existing.deletedAt
            ? {
                marks:
                  existing.marks === null || existing.marks === undefined
                    ? null
                    : Number(existing.marks),
                gradeLetter: existing.gradeLetter ?? null,
                feedback: existing.feedback ?? null,
              }
            : undefined,
        newValue: { marks, gradeLetter: letterRaw, feedback },
      }),
    )

    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    revalidatePath('/faculty/assignments')
    revalidatePath('/faculty')
    revalidatePath('/assignments')
    return { ok: true, message: isCorrection ? 'Grade corrected.' : 'Grade saved.' }
  } catch (error) {
    console.error('saveGrade failed:', error)
    return { ok: false, message: 'Could not save the grade — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Release: bulk-release every unreleased grade on one assignment with a
// single atomic updateMany, notifying each graded student. One
// GRADE_RELEASED audit entry per assignment, listing the grade ids.
// ---------------------------------------------------------------------------

const releaseSchema = z.object({ assignmentId: z.string().min(1) })

export async function releaseGrades(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = releaseSchema.safeParse({ assignmentId: formData.get('assignmentId') })
    if (!parsed.success) return { ok: false, message: 'That assignment looks incomplete.' }

    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    const loaded = await loadAssignmentForWrite(scope, parsed.data.assignmentId)
    if ('error' in loaded) return { ok: false, message: loaded.error }
    const assignment = loaded.assignment

    const grades = await prisma.grade.findMany({
      where: {
        collegeId: scope.collegeId,
        released: false,
        deletedAt: null,
        submission: { assignmentId: assignment.id, deletedAt: null },
      },
      select: { id: true, submission: { select: { studentId: true } } },
    })
    if (grades.length === 0) return { ok: false, message: 'Nothing to release yet.' }

    const gradeIds = grades.map((g) => g.id)
    // The deletedAt guard matters: a student resubmitting between the
    // findMany above and this update soft-deletes their grade, and
    // releasing it would let the next saveGrade resurrect it as
    // released. The single statement is the atomicity — there is no
    // surrounding transaction, by design.
    await prisma.grade.updateMany({
      where: { id: { in: gradeIds }, deletedAt: null },
      data: { released: true },
    })

    for (const grade of grades) {
      await bestEffort('grade-released notification', () =>
        notify({
          collegeId: scope.collegeId,
          userId: grade.submission.studentId,
          title: `Grade released: ${assignment.title}`,
          body: 'Your grade is out — open the assignment to see it.',
          type: 'GRADE',
          relatedId: assignment.id,
          event: 'gradeReleased',
        }),
      )
    }

    await bestEffort('GRADE_RELEASED audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'GRADE_RELEASED',
        entityType: 'Assignment',
        entityId: assignment.id,
        newValue: { assignmentId: assignment.id, gradeIds },
      }),
    )

    revalidatePath(`/faculty/assignments/${assignment.id}/grade`)
    revalidatePath('/faculty/assignments')
    revalidatePath('/faculty')
    revalidatePath('/assignments')
    return {
      ok: true,
      message: `Released ${grades.length} grade${grades.length === 1 ? '' : 's'}.`,
    }
  } catch (error) {
    console.error('releaseGrades failed:', error)
    return { ok: false, message: 'Could not release the grades — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Notes — faculty publish (spec F3) + delete.
// ---------------------------------------------------------------------------

const facultyNoteUploadSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subjectId: z.string().min(1),
  sectionId: z.string().min(1),
  visibility: z.enum(['SECTION', 'SUBJECT', 'COLLEGE', 'PRIVATE']),
})

export async function uploadFacultyNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD'])
  try {
    const parsed = facultyNoteUploadSchema.safeParse({
      title: formData.get('title'),
      subjectId: formData.get('subjectId'),
      sectionId: formData.get('sectionId'),
      visibility: formData.get('visibility'),
    })
    if (!parsed.success) return { ok: false, message: 'Check the note details and try again.' }
    const scope = await getFacultyScope(ctx)
    if (!scope) return { ok: false, message: 'Your faculty assignment could not be found.' }
    // Upload only for the caller's own classes — an HoD who does not
    // teach the class may not publish notes for it (view-only, as in
    // F1/F2). The section is the class the note is for; SUBJECT and
    // COLLEGE notes still carry the subject, so students of other
    // sections find them under it.
    if (!scope.ownKeys.includes(assignmentKey(parsed.data.subjectId, parsed.data.sectionId))) {
      return { ok: false, message: 'You are not assigned to this class.' }
    }

    const file = fileFrom(formData, 'file')
    if (!file) return { ok: false, message: 'Attach a file to upload.' }
    const fileError = await validateUploadContent(file, FILE_LIMITS.noteMimeTypes)
    if (fileError) return { ok: false, message: fileError }
    const quotaError = await checkCollegeStorageQuota(scope.collegeId, file.size)
    if (quotaError) return { ok: false, message: quotaError }

    const storage = getFileStorage()
    let storageKey: string
    try {
      const ref = await storage.upload({
        collegeId: scope.collegeId,
        ownerId: ctx.user.id,
        kind: 'notes',
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        file,
      })
      storageKey = ref.key
    } catch (error) {
      if (error instanceof StorageNotConfiguredError) {
        return {
          ok: false,
          message:
            'File upload is not available yet — the college has not set up file storage. Your note was not saved.',
        }
      }
      return { ok: false, message: 'Note upload failed — try again.' }
    }

    const result = await prisma
      .$transaction(async (tx) => {
        const fileRow = await tx.file.create({
          data: {
            collegeId: scope.collegeId,
            ownerId: ctx.user.id,
            storageKey,
            fileName: file.name,
            mimeType: file.type,
            sizeBytes: file.size,
            visibility: parsed.data.visibility,
            subjectId: parsed.data.subjectId,
            sectionId: parsed.data.visibility === 'SECTION' ? parsed.data.sectionId : null,
          },
        })
        const note = await tx.note.create({
          data: {
            collegeId: scope.collegeId,
            title: parsed.data.title,
            subjectId: parsed.data.subjectId,
            fileId: fileRow.id,
            uploadedById: ctx.user.id,
            type: noteTypeFromMime(file.type, file.name),
            visibility: parsed.data.visibility,
          },
        })
        return { note, fileRow }
      })
      .catch(async (error) => {
        // The upload already happened, so a failed transaction would
        // orphan the new blob — remove it (the Phase 1 pattern).
        console.error('Faculty note upload failed:', error)
        await deleteBlobBestEffort(storage, storageKey)
        return null
      })
    if (!result) return { ok: false, message: 'Note upload failed — try again.' }
    const { note, fileRow } = result

    await scanUploadedFile(fileRow.id)

    await bestEffort('Note published audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'NOTE_PUBLISHED',
        entityType: 'Note',
        entityId: note.id,
        newValue: {
          title: parsed.data.title,
          subjectId: parsed.data.subjectId,
          visibility: parsed.data.visibility,
        },
      }),
    )

    // A new note is a real event: students in its scope hear about
    // it. PRIVATE notes notify nobody; the author is never notified
    // of their own upload (notifyScope excludes them).
    if (parsed.data.visibility !== 'PRIVATE') {
      const subjectName =
        scope.assignments.find((a) => a.subjectId === parsed.data.subjectId)?.subjectName ??
        'your subject'
      const target: NotifyScopeTarget =
        parsed.data.visibility === 'SECTION'
          ? {
              scope: 'SECTION',
              sectionId: parsed.data.sectionId,
              subjectId: parsed.data.subjectId,
            }
          : parsed.data.visibility === 'SUBJECT'
            ? { scope: 'SUBJECT', subjectId: parsed.data.subjectId }
            : { scope: 'COLLEGE' }
      // Deliberately ungated (A5 rebase): note notifications are
      // type SYSTEM, which has no key in the notification events map
      // — the map governs the events it names, nothing else.
      await bestEffort('Note notification', () =>
        notifyScope({
          collegeId: scope.collegeId,
          target,
          title: `New note: ${parsed.data.title}`,
          body: `${ctx.user.name} shared a note for ${subjectName}.`,
          type: 'SYSTEM',
          relatedId: note.id,
          excludeUserId: ctx.user.id,
        }),
      )
    }

    revalidatePath('/faculty/notes')
    return { ok: true, message: 'Note published.' }
  } catch (error) {
    console.error('Faculty note upload failed:', error)
    return { ok: false, message: 'Note upload failed — try again.' }
  }
}

const deleteFacultyNoteSchema = z.object({ noteId: z.string().min(1) })

export async function deleteFacultyNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = deleteFacultyNoteSchema.safeParse({ noteId: formData.get('noteId') })
    if (!parsed.success) return { ok: false, message: 'That note was not found.' }
    const collegeId = ctx.collegeId
    if (!collegeId) return { ok: false, message: 'That note was not found.' }

    const note = await prisma.note.findFirst({
      where: { id: parsed.data.noteId, collegeId, deletedAt: null },
      select: {
        id: true,
        fileId: true,
        uploadedById: true,
        file: { select: { storageKey: true } },
      },
    })
    if (!note) return { ok: false, message: 'That note was not found.' }
    // Delete by the owner or a college admin only — another faculty
    // member may not delete a colleague's note.
    if (note.uploadedById !== ctx.user.id && !ctx.roles.includes('COLLEGE_ADMIN')) {
      return { ok: false, message: 'You can only delete notes you uploaded.' }
    }

    await prisma.$transaction(async (tx) => {
      await tx.note.update({ where: { id: note.id }, data: { deletedAt: new Date() } })
      if (note.fileId) {
        await tx.file.update({ where: { id: note.fileId }, data: { deletedAt: new Date() } })
      }
    })
    if (note.file) await deleteBlobBestEffort(getFileStorage(), note.file.storageKey)
    await bestEffort('Note deletion audit', () =>
      writeAudit({
        collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'NOTE_DELETED',
        entityType: 'Note',
        entityId: note.id,
      }),
    )
    revalidatePath('/faculty/notes')
    return { ok: true, message: 'Note deleted.' }
  } catch (error) {
    console.error('Faculty note deletion failed:', error)
    return { ok: false, message: 'Could not delete the note — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Announcements — post (spec F3) + delete.
// ---------------------------------------------------------------------------

const postAnnouncementSchema = z.object({
  title: z.string().trim().min(2).max(120),
  body: z.string().trim().min(1).max(5000),
  category: z.enum(['ACADEMIC', 'EVENT', 'PLACEMENT', 'ADMIN']),
  scope: z.enum(['SECTION', 'SUBJECT', 'DEPARTMENT', 'COLLEGE']),
  subjectId: z.string().min(1).optional(),
  sectionId: z.string().min(1).optional(),
  pinned: z
    .enum(['true', 'false'])
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
})

export async function postAnnouncement(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = postAnnouncementSchema.safeParse({
      title: formData.get('title'),
      body: formData.get('body'),
      category: formData.get('category'),
      scope: formData.get('scope'),
      subjectId: formData.get('subjectId') ?? undefined,
      sectionId: formData.get('sectionId') ?? undefined,
      pinned: formData.get('pinned') ?? undefined,
    })
    if (!parsed.success) return { ok: false, message: 'Add a title and body, then try again.' }
    const collegeId = ctx.collegeId
    if (!collegeId) return { ok: false, message: 'Your college could not be found.' }
    const roError = await readOnlyError(collegeId)
    if (roError) return { ok: false, message: roError }
    const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
    const isHod = ctx.roles.includes('HOD')
    const pinned = parsed.data.pinned
    if (pinned && !isHod && !isAdmin) {
      return { ok: false, message: 'Only heads of department and admins can pin announcements.' }
    }

    // Faculty/HoD scope comes from their assignments; an admin-only
    // caller has none and may only post COLLEGE scope.
    const scope = ctx.roles.includes('FACULTY') || isHod ? await getFacultyScope(ctx) : null

    let targetId: string
    let target: NotifyScopeTarget
    let targetLabel: string
    if (parsed.data.scope === 'SECTION') {
      const subjectId = parsed.data.subjectId
      const sectionId = parsed.data.sectionId
      if (!subjectId || !sectionId) {
        return { ok: false, message: 'Pick a class to announce to.' }
      }
      // A class announcement is to a section (the model stores only
      // the section id), but the caller must hold the full pair —
      // posting to a section of a subject they do not teach is
      // refused, not silently widened to the section.
      if (
        !scope ||
        !scope.assignments.some(
          (a) => assignmentKey(a.subjectId, a.sectionId) === assignmentKey(subjectId, sectionId),
        )
      ) {
        return { ok: false, message: 'That class is not one of yours.' }
      }
      targetId = sectionId
      target = { scope: 'SECTION', sectionId }
      targetLabel = `Section ${scope.assignments.find((a) => a.sectionId === sectionId)?.sectionName ?? ''}`
    } else if (parsed.data.scope === 'SUBJECT') {
      const subjectId = parsed.data.subjectId
      if (!subjectId) return { ok: false, message: 'Pick a subject to announce to.' }
      if (!scope || !scope.subjectIds.includes(subjectId)) {
        return { ok: false, message: 'That subject is not one of yours.' }
      }
      targetId = subjectId
      target = { scope: 'SUBJECT', subjectId }
      targetLabel = scope.assignments.find((a) => a.subjectId === subjectId)?.subjectName ?? ''
    } else if (parsed.data.scope === 'DEPARTMENT') {
      if (!isHod || !scope?.department) {
        return { ok: false, message: 'Only heads of department can post to a whole department.' }
      }
      targetId = scope.department.id
      target = { scope: 'DEPARTMENT', departmentId: targetId }
      targetLabel = scope.department.name
    } else {
      if (!isAdmin) {
        return { ok: false, message: 'Only college admins can post to the whole college.' }
      }
      targetId = collegeId
      target = { scope: 'COLLEGE' }
      targetLabel = 'Whole college'
    }

    const announcement = await prisma.announcement.create({
      data: {
        collegeId,
        title: parsed.data.title,
        body: parsed.data.body,
        category: parsed.data.category,
        postedById: ctx.user.id,
        targetScope: parsed.data.scope,
        targetId,
        pinned,
      },
    })
    await bestEffort('Announcement posted audit', () =>
      writeAudit({
        collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ANNOUNCEMENT_POSTED',
        entityType: 'Announcement',
        entityId: announcement.id,
        newValue: {
          title: parsed.data.title,
          scope: parsed.data.scope,
          targetId,
          target: targetLabel,
          pinned,
        },
      }),
    )
    await bestEffort('Announcement notification', () =>
      notifyScope({
        collegeId,
        target,
        title: parsed.data.title,
        body: parsed.data.body,
        type: 'ANNOUNCEMENT',
        relatedId: announcement.id,
        excludeUserId: ctx.user.id,
        event: 'announcement',
      }),
    )
    revalidatePath('/faculty/announcements')
    return { ok: true, message: 'Announcement posted.' }
  } catch (error) {
    console.error('Post announcement failed:', error)
    return { ok: false, message: 'Could not post the announcement — try again.' }
  }
}

const deleteAnnouncementSchema = z.object({ announcementId: z.string().min(1) })

export async function deleteAnnouncement(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = deleteAnnouncementSchema.safeParse({
      announcementId: formData.get('announcementId'),
    })
    if (!parsed.success) return { ok: false, message: 'That announcement was not found.' }
    const collegeId = ctx.collegeId
    if (!collegeId) return { ok: false, message: 'That announcement was not found.' }

    const row = await prisma.announcement.findFirst({
      where: { id: parsed.data.announcementId, collegeId, deletedAt: null },
      select: { id: true, postedById: true, targetScope: true, targetId: true },
    })
    if (!row) return { ok: false, message: 'That announcement was not found.' }
    if (row.postedById !== ctx.user.id && !ctx.roles.includes('COLLEGE_ADMIN')) {
      return { ok: false, message: 'You can only delete announcements you posted.' }
    }

    await prisma.announcement.update({ where: { id: row.id }, data: { deletedAt: new Date() } })
    // Deleting an announcement does not delete the notifications it
    // already generated — students keep the record of it.
    await bestEffort('Announcement deletion audit', () =>
      writeAudit({
        collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ANNOUNCEMENT_DELETED',
        entityType: 'Announcement',
        entityId: row.id,
        newValue: { scope: row.targetScope, targetId: row.targetId },
      }),
    )
    revalidatePath('/faculty/announcements')
    return { ok: true, message: 'Announcement deleted.' }
  } catch (error) {
    console.error('Announcement deletion failed:', error)
    return { ok: false, message: 'Could not delete the announcement — try again.' }
  }
}
