'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { impersonationMarker, requireCollegeAdmin } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { getCollegeSettings } from '@/lib/college-settings'
import { prisma } from '@/lib/prisma'
import type { Prisma } from '@prisma/client'
import { findSlotConflict, slotHasHeldSession, type SlotConflict } from '@/lib/admin-timetable'
import { WEEKDAY_SHORT } from '@/lib/timetable'

import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Admin timetable Server Actions (Phase 2, A3). Every action
// re-verifies the session and the COLLEGE_ADMIN role against the
// database — the client is never trusted. Every input goes through
// Zod. Every result is { ok, message } so the UI can show it as-is.
//
// Rules (spec A3):
// - Form-based slots only; drag-and-drop is a later enhancement.
// - Conflict = same section / faculty / room + same day + strictly
//   overlapping times. Back-to-back (end == start) is not a conflict.
// - A slot may be subject-less (titled, e.g. "Mentoring Hour"); then
//   a title is required.
// - When a subject is chosen and no faculty is given, the faculty
//   defaults to the teacher assigned to that subject + section.
// - A chosen faculty member who is not yet assigned to the subject +
//   section is still saved: the save creates the missing
//   FacultyAssignment row (and the audit entry notes it).
// - Unpublishing a slot whose lecture already has a held attendance
//   session is refused. Deleting a slot is a hard delete — a slot is
//   a plan, not a record of something that happened; held sessions
//   are AttendanceSession rows and are unaffected.

const timeSchema = z
  .string()
  .regex(
    /^([01]\d|2[0-3]):(00|30)$/,
    'Time must be on the hour or half hour (e.g. 09:00 or 09:30).',
  )

const optionalId = (value: FormDataEntryValue | null): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

const slotFormSchema = z
  .object({
    slotId: z.string().min(1).optional(),
    dayOfWeek: z.coerce.number().int().min(0).max(5),
    startTime: timeSchema,
    endTime: timeSchema,
    sectionId: z.string().min(1, 'Pick a section.'),
    subjectId: z.string().nullable(),
    facultyId: z.string().nullable(),
    room: z.string().trim().max(40).nullable(),
    type: z.enum(['LECTURE', 'LAB', 'TUTORIAL', 'BREAK']),
    isExam: z.boolean(),
    title: z.string().trim().max(120).nullable(),
  })
  .refine((v) => v.startTime < v.endTime, {
    message: 'End time must be after the start time.',
    path: ['endTime'],
  })
  .refine((v) => v.subjectId !== null || (v.title !== null && v.title.length > 0), {
    message: 'Give the slot a title when it has no subject.',
    path: ['title'],
  })

type SlotForm = z.infer<typeof slotFormSchema>

function parseSlotForm(formData: FormData): SlotForm | null {
  const parsed = slotFormSchema.safeParse({
    slotId: optionalId(formData.get('slotId')) ?? undefined,
    dayOfWeek: formData.get('dayOfWeek'),
    startTime: formData.get('startTime'),
    endTime: formData.get('endTime'),
    sectionId: formData.get('sectionId'),
    subjectId: optionalId(formData.get('subjectId')),
    facultyId: optionalId(formData.get('facultyId')),
    room: optionalId(formData.get('room')),
    type: formData.get('type'),
    isExam: formData.get('isExam') === 'on',
    title: optionalId(formData.get('title')),
  })
  return parsed.success ? parsed.data : null
}

function slotLabel(slot: { subjectName: string | null; title: string | null }): string {
  return slot.subjectName ?? slot.title ?? 'A class'
}

function conflictMessage(conflict: SlotConflict): string {
  const day = WEEKDAY_SHORT[conflict.dayOfWeek] ?? ''
  return (
    `Clashes with ${slotLabel(conflict)}, ${conflict.sectionName}, ` +
    `${day} ${conflict.startTime}–${conflict.endTime}` +
    (conflict.room ? `, Room ${conflict.room}.` : '.')
  )
}

/** Resolve the references a slot save needs, refusing forged ids.
 * Returns the defaulted faculty id when a subject is chosen and no
 * faculty was given (the assigned teacher for that subject +
 * section), or null when there is no assignment to default from. */
async function resolveSlotRefs(
  collegeId: string,
  termId: string,
  values: SlotForm,
): Promise<{ ok: true; facultyId: string | null } | { ok: false; message: string }> {
  const section = await prisma.section.findFirst({
    where: { id: values.sectionId, collegeId },
    select: { id: true },
  })
  if (!section) return { ok: false, message: 'That section does not belong to this college.' }

  if (values.subjectId) {
    const subject = await prisma.subject.findFirst({
      where: { id: values.subjectId, collegeId, termId },
      select: { id: true },
    })
    if (!subject) return { ok: false, message: 'That subject does not belong to this term.' }
  }

  if (values.facultyId) {
    const faculty = await prisma.user.findFirst({
      where: {
        id: values.facultyId,
        collegeId,
        isActive: true,
        deletedAt: null,
        roles: { some: { role: { in: ['FACULTY', 'HOD'] } } },
      },
      select: { id: true },
    })
    if (!faculty)
      return { ok: false, message: 'That faculty member does not belong to this college.' }
    return { ok: true, facultyId: values.facultyId }
  }

  // No faculty given: default to the teacher assigned to this
  // subject + section for the active term, if there is one.
  if (values.subjectId) {
    const assignment = await prisma.facultyAssignment.findFirst({
      where: {
        collegeId,
        termId,
        subjectId: values.subjectId,
        sectionId: values.sectionId,
      },
      select: { facultyId: true },
      orderBy: { createdAt: 'asc' },
    })
    return { ok: true, facultyId: assignment?.facultyId ?? null }
  }
  return { ok: true, facultyId: null }
}

/** Create the missing FacultyAssignment for a slot's (faculty,
 * subject, section, term) when there is none. Returns true when a
 * row was created — the audit entry notes it. */
async function ensureAssignment(
  tx: Prisma.TransactionClient,
  collegeId: string,
  termId: string,
  facultyId: string,
  subjectId: string,
  sectionId: string,
): Promise<boolean> {
  const existing = await tx.facultyAssignment.findFirst({
    where: { collegeId, termId, facultyId, subjectId, sectionId },
    select: { id: true },
  })
  if (existing) return false
  await tx.facultyAssignment.create({
    data: { collegeId, termId, facultyId, subjectId, sectionId },
  })
  return true
}

function slotAuditValue(slot: {
  dayOfWeek: number
  startTime: string
  endTime: string
  sectionId: string
  subjectId: string | null
  facultyId: string | null
  room: string | null
  type: string
  isExam: boolean
  published: boolean
}) {
  return {
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
    sectionId: slot.sectionId,
    subjectId: slot.subjectId,
    facultyId: slot.facultyId,
    room: slot.room,
    type: slot.type,
    isExam: slot.isExam,
    published: slot.published,
  }
}

// ---------------------------------------------------------------------------
// Create / update
// ---------------------------------------------------------------------------

export async function createTimetableSlot(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const values = parseSlotForm(formData)
  if (!values) return { ok: false, message: 'Check the slot details and try again.' }
  try {
    const termId = await activeTermId(admin.collegeId)
    const refs = await resolveSlotRefs(admin.collegeId, termId, values)
    if (!refs.ok) return refs

    const conflict = await findSlotConflict(admin.collegeId, termId, {
      dayOfWeek: values.dayOfWeek,
      startTime: values.startTime,
      endTime: values.endTime,
      sectionId: values.sectionId,
      subjectId: values.subjectId,
      facultyId: refs.facultyId,
      room: values.room,
    })
    if (conflict) return { ok: false, message: conflictMessage(conflict) }

    const created = await prisma.$transaction(async (tx) => {
      const slot = await tx.timetableSlot.create({
        data: {
          collegeId: admin.collegeId,
          termId,
          sectionId: values.sectionId,
          subjectId: values.subjectId,
          facultyId: refs.facultyId,
          title: values.title,
          dayOfWeek: values.dayOfWeek,
          startTime: values.startTime,
          endTime: values.endTime,
          room: values.room,
          type: values.type,
          isExam: values.isExam,
          published: true,
        },
      })
      let assignmentCreated = false
      if (refs.facultyId && values.subjectId) {
        assignmentCreated = await ensureAssignment(
          tx,
          admin.collegeId,
          termId,
          refs.facultyId,
          values.subjectId,
          values.sectionId,
        )
      }
      return { slot, assignmentCreated }
    })

    await bestEffort('TIMETABLE_SLOT_CREATED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'TIMETABLE_SLOT_CREATED',
        entityType: 'TimetableSlot',
        entityId: created.slot.id,
        newValue: {
          ...slotAuditValue(created.slot),
          ...(created.assignmentCreated ? { assignmentCreated: true } : {}),
        },
      }),
    )
    revalidatePath('/admin/timetable')
    return {
      ok: true,
      message: created.assignmentCreated
        ? 'Slot created — the faculty member is now assigned to this class.'
        : 'Slot created.',
    }
  } catch {
    return { ok: false, message: 'Could not create the slot — try again.' }
  }
}

export async function updateTimetableSlot(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const values = parseSlotForm(formData)
  if (!values || !values.slotId) {
    return { ok: false, message: 'Check the slot details and try again.' }
  }
  try {
    const termId = await activeTermId(admin.collegeId)
    const existing = await prisma.timetableSlot.findFirst({
      where: { id: values.slotId, collegeId: admin.collegeId, termId },
    })
    if (!existing) return { ok: false, message: 'That slot no longer exists.' }

    const refs = await resolveSlotRefs(admin.collegeId, termId, values)
    if (!refs.ok) return refs

    const conflict = await findSlotConflict(
      admin.collegeId,
      termId,
      {
        dayOfWeek: values.dayOfWeek,
        startTime: values.startTime,
        endTime: values.endTime,
        sectionId: values.sectionId,
        subjectId: values.subjectId,
        facultyId: refs.facultyId,
        room: values.room,
      },
      values.slotId,
    )
    if (conflict) return { ok: false, message: conflictMessage(conflict) }

    const updated = await prisma.$transaction(async (tx) => {
      const slot = await tx.timetableSlot.update({
        where: { id: values.slotId },
        data: {
          sectionId: values.sectionId,
          subjectId: values.subjectId,
          facultyId: refs.facultyId,
          title: values.title,
          dayOfWeek: values.dayOfWeek,
          startTime: values.startTime,
          endTime: values.endTime,
          room: values.room,
          type: values.type,
          isExam: values.isExam,
        },
      })
      let assignmentCreated = false
      if (refs.facultyId && values.subjectId) {
        assignmentCreated = await ensureAssignment(
          tx,
          admin.collegeId,
          termId,
          refs.facultyId,
          values.subjectId,
          values.sectionId,
        )
      }
      return { slot, assignmentCreated }
    })

    await bestEffort('TIMETABLE_SLOT_UPDATED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'TIMETABLE_SLOT_UPDATED',
        entityType: 'TimetableSlot',
        entityId: updated.slot.id,
        previousValue: slotAuditValue(existing),
        newValue: {
          ...slotAuditValue(updated.slot),
          ...(updated.assignmentCreated ? { assignmentCreated: true } : {}),
        },
      }),
    )
    revalidatePath('/admin/timetable')
    return {
      ok: true,
      message: updated.assignmentCreated
        ? 'Slot updated — the faculty member is now assigned to this class.'
        : 'Slot updated.',
    }
  } catch {
    return { ok: false, message: 'Could not update the slot — try again.' }
  }
}

async function activeTermId(collegeId: string): Promise<string> {
  const term = await prisma.term.findFirst({
    where: { collegeId, isActive: true },
    select: { id: true },
  })
  // The scope loader already guarantees an active term; this throws
  // only if the term vanished between the page load and the save.
  if (!term) throw new Error('No active term')
  return term.id
}

// ---------------------------------------------------------------------------
// Delete / publish
// ---------------------------------------------------------------------------

export async function deleteTimetableSlot(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const slotId = optionalId(formData.get('slotId'))
  if (!slotId) return { ok: false, message: 'That slot no longer exists.' }
  try {
    const termId = await activeTermId(admin.collegeId)
    const existing = await prisma.timetableSlot.findFirst({
      where: { id: slotId, collegeId: admin.collegeId, termId },
    })
    if (!existing) return { ok: false, message: 'That slot no longer exists.' }
    // Hard delete: a slot is a plan, not a record of something that
    // happened. Sessions already held are AttendanceSession rows and
    // are unaffected.
    await prisma.timetableSlot.delete({ where: { id: slotId } })
    await bestEffort('TIMETABLE_SLOT_DELETED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'TIMETABLE_SLOT_DELETED',
        entityType: 'TimetableSlot',
        entityId: slotId,
        previousValue: slotAuditValue(existing),
      }),
    )
    revalidatePath('/admin/timetable')
    return { ok: true, message: 'Slot deleted.' }
  } catch {
    return { ok: false, message: 'Could not delete the slot — try again.' }
  }
}

export async function setTimetableSlotPublished(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const slotId = optionalId(formData.get('slotId'))
  const published = formData.get('published') === 'true'
  if (!slotId) return { ok: false, message: 'That slot no longer exists.' }
  try {
    const termId = await activeTermId(admin.collegeId)
    const existing = await prisma.timetableSlot.findFirst({
      where: { id: slotId, collegeId: admin.collegeId, termId },
    })
    if (!existing) return { ok: false, message: 'That slot no longer exists.' }
    if (existing.published === published) {
      return {
        ok: true,
        message: published ? 'Slot is already published.' : 'Slot is already unpublished.',
      }
    }
    if (!published && (await slotHasHeldSession(existing))) {
      return { ok: false, message: 'Attendance was already marked for this lecture.' }
    }
    // Re-publishing checks the live timetable: a slot created while
    // this one was unpublished may now occupy its room, teacher, or
    // section, and a re-published slot must not silently clash with
    // it. findSlotConflict only sees published slots, and excludes
    // this slot itself.
    if (published) {
      const conflict = await findSlotConflict(
        admin.collegeId,
        termId,
        {
          dayOfWeek: existing.dayOfWeek,
          startTime: existing.startTime,
          endTime: existing.endTime,
          sectionId: existing.sectionId,
          subjectId: existing.subjectId,
          facultyId: existing.facultyId,
          room: existing.room,
        },
        existing.id,
      )
      if (conflict) return { ok: false, message: conflictMessage(conflict) }
    }
    const updated = await prisma.timetableSlot.update({
      where: { id: slotId },
      data: { published },
    })
    await bestEffort('TIMETABLE_SLOT_PUBLISHED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: published ? 'TIMETABLE_SLOT_PUBLISHED' : 'TIMETABLE_SLOT_UNPUBLISHED',
        entityType: 'TimetableSlot',
        entityId: slotId,
        previousValue: { published: existing.published },
        newValue: { published: updated.published },
      }),
    )
    revalidatePath('/admin/timetable')
    return {
      ok: true,
      message: published
        ? 'Slot published — students can see it again.'
        : 'Slot unpublished — students no longer see it.',
    }
  } catch {
    return { ok: false, message: 'Could not change the slot — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Holidays (College.settings.holidays)
// ---------------------------------------------------------------------------

/** Real calendar date: "2026-02-30" passes the YYYY-MM-DD regex but
 * is not a date — `new Date` silently rolls it to Mar 2, so the
 * stored holiday and the .ics EXDATE would use the wrong day.
 * Round-trip check: build the date and verify every part matches. */
function isRealDate(value: string): boolean {
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

const holidaySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Holiday date must be YYYY-MM-DD.')
    .refine(isRealDate, 'That date does not exist.'),
  name: z.string().trim().min(1, 'Give the holiday a name.').max(120),
})

export async function addHoliday(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const parsed = holidaySchema.safeParse({
    date: formData.get('date'),
    name: formData.get('name'),
  })
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Check the holiday details.' }
  }
  try {
    const settings = await getCollegeSettings(admin.collegeId)
    if (settings.holidays.some((h) => h.date === parsed.data.date)) {
      return { ok: false, message: `A holiday already exists on ${parsed.data.date}.` }
    }
    const holidays = [...settings.holidays, parsed.data].sort((a, b) => (a.date < b.date ? -1 : 1))
    await prisma.college.update({
      where: { id: admin.collegeId },
      data: { settings: { ...settings, holidays } },
    })
    await bestEffort('HOLIDAY_ADDED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'HOLIDAY_ADDED',
        entityType: 'College',
        entityId: admin.collegeId,
        newValue: { date: parsed.data.date, name: parsed.data.name },
      }),
    )
    revalidatePath('/admin/timetable')
    return { ok: true, message: 'Holiday added.' }
  } catch {
    return { ok: false, message: 'Could not add the holiday — try again.' }
  }
}

export async function removeHoliday(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'This page is for college admins.' }
  const date = typeof formData.get('date') === 'string' ? (formData.get('date') as string) : ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return { ok: false, message: 'That holiday no longer exists.' }
  }
  try {
    const settings = await getCollegeSettings(admin.collegeId)
    const found = settings.holidays.find((h) => h.date === date)
    if (!found) return { ok: false, message: 'That holiday no longer exists.' }
    const holidays = settings.holidays.filter((h) => h.date !== date)
    await prisma.college.update({
      where: { id: admin.collegeId },
      data: { settings: { ...settings, holidays } },
    })
    await bestEffort('HOLIDAY_REMOVED audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        impersonation: impersonationMarker(admin),
        action: 'HOLIDAY_REMOVED',
        entityType: 'College',
        entityId: admin.collegeId,
        previousValue: { date: found.date, name: found.name },
      }),
    )
    revalidatePath('/admin/timetable')
    return { ok: true, message: 'Holiday removed.' }
  } catch {
    return { ok: false, message: 'Could not remove the holiday — try again.' }
  }
}
