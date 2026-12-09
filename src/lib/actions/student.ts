'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { Prisma } from '@prisma/client'

import { requireAuth } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { getCollegeSettings } from '@/lib/college-settings'
import {
  FILE_LIMITS,
  StorageNotConfiguredError,
  getFileStorage,
  validateUploadFile,
} from '@/lib/files/storage'
import { notify, notifyCollegeAdmins } from '@/lib/notifications'
import { prisma } from '@/lib/prisma'
import { getStudentScope } from '@/lib/student-data'

// Student Server Actions (Phase 1, T2). Every action re-verifies the
// session and the caller's enrolment against the database — the client
// is never trusted. Every input goes through Zod. Every result is
// { ok, message } so the UI can show it as-is.
//
// File uploads go through the storage abstraction (see
// src/lib/files/storage.ts). The Vercel Blob store is not created yet,
// so uploads and downloads fail with an honest "not available yet"
// message — never faked with in-memory or local-disk storage.

type ActionResult = { ok: boolean; message: string }

function fileFrom(formData: FormData, key: string): File | null {
  const value = formData.get(key)
  return value instanceof File && value.size > 0 ? value : null
}

// ---------------------------------------------------------------------------
// Assignments — submit (with deadline, late and resubmission rules).
// ---------------------------------------------------------------------------

const submitSchema = z.object({
  assignmentId: z.string().min(1),
  note: z.string().trim().max(500).optional(),
})

export async function submitAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = submitSchema.safeParse({
    assignmentId: formData.get('assignmentId'),
    note: formData.get('note') ?? undefined,
  })
  if (!parsed.success) return { ok: false, message: 'That submission looks incomplete.' }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }

  const assignment = await prisma.assignment.findFirst({
    where: {
      id: parsed.data.assignmentId,
      collegeId: scope.collegeId,
      termId: scope.term.id,
      subjectId: { in: scope.subjectIds },
      OR: [{ sectionId: null }, { sectionId: { in: scope.sectionIds } }],
      status: { in: ['PUBLISHED', 'CLOSED'] },
      deletedAt: null,
    },
    select: {
      id: true,
      title: true,
      dueDate: true,
      status: true,
      allowLate: true,
      resubmissionAllowed: true,
      subjectId: true,
      submissions: {
        where: { studentId: ctx.user.id, deletedAt: null },
        select: { id: true, grade: { select: { released: true } } },
      },
    },
  })
  if (!assignment) return { ok: false, message: 'That assignment is not available to you.' }
  if (assignment.status === 'CLOSED') {
    return { ok: false, message: 'That assignment is closed and no longer accepts submissions.' }
  }

  const existing = assignment.submissions[0]
  if (existing?.grade?.released) {
    return { ok: false, message: 'That assignment is already graded — it cannot be resubmitted.' }
  }
  if (existing && !assignment.resubmissionAllowed) {
    return { ok: false, message: 'That assignment does not allow resubmission.' }
  }

  // Deadline: within the college's late-grace window the submission is
  // still on time; after it, the late flag applies only when the
  // assignment allows late submissions at all.
  const settings = await getCollegeSettings(scope.collegeId)
  const graceMs = settings.lateGraceHours * 3600000
  const now = new Date()
  const isLate = now > new Date(assignment.dueDate.getTime() + graceMs)
  if (isLate && !assignment.allowLate) {
    return { ok: false, message: 'The deadline for that assignment has passed.' }
  }

  const file = fileFrom(formData, 'file')
  if (!file) return { ok: false, message: 'Attach a file to submit.' }
  const fileError = validateUploadFile(file, FILE_LIMITS.submissionMimeTypes)
  if (fileError) return { ok: false, message: fileError }

  const storage = getFileStorage()
  let storageKey: string
  try {
    const ref = await storage.upload({
      collegeId: scope.collegeId,
      ownerId: ctx.user.id,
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
          'File upload is not available yet — the college has not set up file storage. Your submission was not saved.',
      }
    }
    // This action's contract is { ok, message } — an upload failure
    // is a plain failure result, never an unhandled throw.
    return { ok: false, message: 'File upload failed — try again.' }
  }

  // An empty note is stored as null, not ''.
  const note = parsed.data.note ? parsed.data.note : null
  const submission = await prisma.$transaction(async (tx) => {
    const fileRow = await tx.file.create({
      data: {
        collegeId: scope.collegeId,
        ownerId: ctx.user.id,
        storageKey,
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        visibility: 'PRIVATE',
        subjectId: assignment.subjectId,
      },
    })
    if (existing) {
      // Resubmission supersedes the old file: the unreleased grade
      // was for that file, so it is cleared (soft-deleted, never
      // hard-deleted) and the teacher re-grades the new submission.
      // TODO (T3): delete the superseded File's blob via
      // storage.delete() once the Blob store exists — the old File row
      // is orphaned until then.
      await tx.grade.updateMany({
        where: { submissionId: existing.id, released: false, deletedAt: null },
        data: { deletedAt: now },
      })
      return tx.submission.update({
        where: { id: existing.id },
        data: { fileId: fileRow.id, note, isLate, submittedAt: now },
      })
    }
    return tx.submission.create({
      data: {
        collegeId: scope.collegeId,
        assignmentId: assignment.id,
        studentId: ctx.user.id,
        fileId: fileRow.id,
        note,
        isLate,
      },
    })
  })

  await writeAudit({
    collegeId: scope.collegeId,
    actorId: ctx.user.id,
    action: existing ? 'SUBMISSION_RESUBMITTED' : 'SUBMISSION_CREATED',
    entityType: 'Submission',
    entityId: submission.id,
  })
  await notify({
    collegeId: scope.collegeId,
    userId: ctx.user.id,
    title: existing ? 'Assignment resubmitted' : 'Assignment submitted',
    body: `"${assignment.title}" was ${isLate ? 'submitted late' : 'submitted'}.`,
    type: 'ASSIGNMENT',
    relatedId: assignment.id,
  })

  revalidatePath('/assignments')
  revalidatePath('/dashboard')
  return {
    ok: true,
    message: isLate ? 'Submitted — marked late.' : 'Submitted.',
  }
}

// ---------------------------------------------------------------------------
// Complaints — file, and reply (students reply; status and assignment
// belong to staff in Phase 2).
// ---------------------------------------------------------------------------

const complaintSchema = z.object({
  subject: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(2000),
  category: z.enum(['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
})

async function nextComplaintNumber(
  tx: Prisma.TransactionClient,
  collegeId: string,
): Promise<string> {
  // Numeric max, computed in memory: complaint numbers are not
  // zero-padded, so a database sort would order them lexicographically
  // (CMP-999 before CMP-2031) and could collide. Read through the
  // transaction client so the max computation participates in the
  // transaction instead of racing it.
  const rows = await tx.complaint.findMany({
    where: { collegeId },
    select: { complaintNumber: true },
  })
  let max = 0
  for (const r of rows) {
    const n = Number.parseInt(r.complaintNumber.replace(/\D/g, ''), 10)
    if (Number.isFinite(n) && n > max) max = n
  }
  return `CMP-${max + 1}`
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002'
}

export async function fileComplaint(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = complaintSchema.safeParse({
    subject: formData.get('subject'),
    description: formData.get('description'),
    category: formData.get('category'),
    priority: formData.get('priority'),
  })
  if (!parsed.success) {
    return { ok: false, message: 'Check the complaint details and try again.' }
  }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }

  const run = async () =>
    prisma.$transaction(async (tx) => {
      const number = await nextComplaintNumber(tx, scope.collegeId)
      const row = await tx.complaint.create({
        data: {
          collegeId: scope.collegeId,
          complaintNumber: number,
          raisedById: ctx.user.id,
          subject: parsed.data.subject,
          description: parsed.data.description,
          category: parsed.data.category,
          priority: parsed.data.priority,
        },
      })
      await tx.complaintHistory.create({
        data: {
          collegeId: scope.collegeId,
          complaintId: row.id,
          actorId: ctx.user.id,
          action: 'FILED',
          toStatus: 'OPEN',
        },
      })
      return row
    })

  let complaint
  try {
    complaint = await run()
  } catch (error) {
    // Two filings can still compute the same number concurrently and
    // collide on @@unique([collegeId, complaintNumber]) — retry the
    // number computation once; the second run re-reads the max.
    // Any other failure is a plain failure, not a throw: this action's
    // contract is { ok, message }.
    if (!isUniqueViolation(error)) {
      console.error('Failed to file complaint:', error)
      return { ok: false, message: 'Could not file the complaint — try again.' }
    }
    try {
      complaint = await run()
    } catch (retryError) {
      console.error('Failed to file complaint on retry:', retryError)
      return { ok: false, message: 'Could not file the complaint — try again.' }
    }
  }

  await writeAudit({
    collegeId: scope.collegeId,
    actorId: ctx.user.id,
    action: 'COMPLAINT_FILED',
    entityType: 'Complaint',
    entityId: complaint.id,
    newValue: { complaintNumber: complaint.complaintNumber },
  })
  await notifyCollegeAdmins({
    collegeId: scope.collegeId,
    title: `New complaint ${complaint.complaintNumber}`,
    body: parsed.data.subject,
    type: 'COMPLAINT',
    relatedId: complaint.id,
  })

  revalidatePath('/complaints')
  return { ok: true, message: `Complaint ${complaint.complaintNumber} filed.` }
}

const replySchema = z.object({
  complaintId: z.string().min(1),
  body: z.string().trim().min(1).max(1000),
})

export async function addComplaintReply(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = replySchema.safeParse({
    complaintId: formData.get('complaintId'),
    body: formData.get('body'),
  })
  if (!parsed.success) return { ok: false, message: 'Write a reply first.' }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }

  const complaint = await prisma.complaint.findFirst({
    where: {
      id: parsed.data.complaintId,
      collegeId: scope.collegeId,
      raisedById: ctx.user.id,
      deletedAt: null,
    },
    select: { id: true, complaintNumber: true, status: true },
  })
  if (!complaint) return { ok: false, message: 'That complaint is not yours.' }
  if (complaint.status === 'RESOLVED' || complaint.status === 'CLOSED') {
    return {
      ok: false,
      message: 'That complaint is closed — file a new one if the issue continues.',
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.complaintReply.create({
      data: {
        collegeId: scope.collegeId,
        complaintId: complaint.id,
        authorId: ctx.user.id,
        body: parsed.data.body,
        isInternal: false,
      },
    })
    await tx.complaintHistory.create({
      data: {
        collegeId: scope.collegeId,
        complaintId: complaint.id,
        actorId: ctx.user.id,
        action: 'REPLY_ADDED',
      },
    })
  })

  await notifyCollegeAdmins({
    collegeId: scope.collegeId,
    title: `New reply on ${complaint.complaintNumber}`,
    body: parsed.data.body.slice(0, 140),
    type: 'COMPLAINT',
    relatedId: complaint.id,
  })

  revalidatePath('/complaints')
  return { ok: true, message: 'Reply added.' }
}

// ---------------------------------------------------------------------------
// Notifications — read state.
// ---------------------------------------------------------------------------

const notificationSchema = z.object({ notificationId: z.string().min(1) })

export async function markNotificationRead(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = notificationSchema.safeParse({ notificationId: formData.get('notificationId') })
  if (!parsed.success || !ctx.collegeId)
    return { ok: false, message: 'That notification was not found.' }
  const updated = await prisma.notification.updateMany({
    where: { id: parsed.data.notificationId, collegeId: ctx.collegeId, userId: ctx.user.id },
    data: { isRead: true, readAt: new Date() },
  })
  if (updated.count === 0) return { ok: false, message: 'That notification was not found.' }
  revalidatePath('/notifications')
  return { ok: true, message: 'Marked as read.' }
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const ctx = await requireAuth()
  if (!ctx.collegeId) return { ok: false, message: 'Your college could not be found.' }
  await prisma.notification.updateMany({
    where: { collegeId: ctx.collegeId, userId: ctx.user.id, isRead: false },
    data: { isRead: true, readAt: new Date() },
  })
  revalidatePath('/notifications')
  return { ok: true, message: 'All notifications marked as read.' }
}

// ---------------------------------------------------------------------------
// Profile — only the fields the college lets a student edit.
// ---------------------------------------------------------------------------

const profileSchema = z.object({
  phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => v === '' || /^\+?[0-9][0-9\s-]{6,14}$/.test(v), 'Enter a valid phone number.')
    .optional(),
})

export async function updateProfile(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = profileSchema.safeParse({ phone: formData.get('phone') ?? undefined })
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Check the details and try again.',
    }
  }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }
  const settings = await getCollegeSettings(scope.collegeId)
  if (!settings.studentEditableFields.includes('phone')) {
    return { ok: false, message: 'Your college does not let students change their phone number.' }
  }
  await prisma.user.update({
    where: { id: ctx.user.id },
    data: { phone: parsed.data.phone === '' ? null : parsed.data.phone },
  })
  await writeAudit({
    collegeId: scope.collegeId,
    actorId: ctx.user.id,
    action: 'PROFILE_UPDATED',
    entityType: 'User',
    entityId: ctx.user.id,
    newValue: { phone: parsed.data.phone ?? null },
  })
  revalidatePath('/profile')
  return { ok: true, message: 'Profile updated.' }
}

// ---------------------------------------------------------------------------
// Notes — upload (pending Blob) and delete (own notes only).
// ---------------------------------------------------------------------------

const noteUploadSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subjectId: z.string().min(1),
  visibility: z.enum(['SECTION', 'SUBJECT', 'PRIVATE']),
})

function noteTypeFromMime(mimeType: string, fileName: string): 'PDF' | 'DOC' | 'SLIDES' {
  // Recorded type falls back to the file extension, exactly like
  // validateUploadFile does — a browser that reports no MIME type
  // must not record every upload as PDF.
  const ext = fileName.split('.').pop()?.toLowerCase() ?? ''
  if (
    mimeType.includes('presentation') ||
    mimeType.includes('powerpoint') ||
    ext === 'ppt' ||
    ext === 'pptx'
  ) {
    return 'SLIDES'
  }
  if (mimeType.includes('word') || mimeType.includes('msword') || ext === 'doc' || ext === 'docx') {
    return 'DOC'
  }
  return 'PDF'
}

export async function uploadNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = noteUploadSchema.safeParse({
    title: formData.get('title'),
    subjectId: formData.get('subjectId'),
    visibility: formData.get('visibility'),
  })
  if (!parsed.success) return { ok: false, message: 'Check the note details and try again.' }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }
  if (!scope.subjectIds.includes(parsed.data.subjectId)) {
    return { ok: false, message: 'That subject is not one of yours.' }
  }

  const file = fileFrom(formData, 'file')
  if (!file) return { ok: false, message: 'Attach a file to upload.' }
  const fileError = validateUploadFile(file, FILE_LIMITS.noteMimeTypes)
  if (fileError) return { ok: false, message: fileError }

  const storage = getFileStorage()
  let storageKey: string
  try {
    const ref = await storage.upload({
      collegeId: scope.collegeId,
      ownerId: ctx.user.id,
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
    // This action's contract is { ok, message } — an upload failure
    // is a plain failure result, never an unhandled throw.
    return { ok: false, message: 'Note upload failed — try again.' }
  }

  const note = await prisma.$transaction(async (tx) => {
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
        // Section-visible notes go to the primary section: a student
        // in two sections picks one audience by uploading per section
        // is Phase 2 work, not a silent widening to both.
        sectionId: parsed.data.visibility === 'SECTION' ? scope.sectionId : null,
      },
    })
    return tx.note.create({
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
  })

  await writeAudit({
    collegeId: scope.collegeId,
    actorId: ctx.user.id,
    action: 'NOTE_UPLOADED',
    entityType: 'Note',
    entityId: note.id,
    newValue: { title: parsed.data.title },
  })
  revalidatePath('/notes')
  return { ok: true, message: 'Note uploaded.' }
}

const deleteNoteSchema = z.object({ noteId: z.string().min(1) })

export async function deleteNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = deleteNoteSchema.safeParse({ noteId: formData.get('noteId') })
  if (!parsed.success) return { ok: false, message: 'That note was not found.' }
  const scope = await getStudentScope(ctx)
  if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }

  const note = await prisma.note.findFirst({
    where: {
      id: parsed.data.noteId,
      collegeId: scope.collegeId,
      uploadedById: ctx.user.id,
      deletedAt: null,
    },
    select: { id: true, fileId: true },
  })
  if (!note) return { ok: false, message: 'You can only delete notes you uploaded.' }

  await prisma.$transaction(async (tx) => {
    await tx.note.update({ where: { id: note.id }, data: { deletedAt: new Date() } })
    if (note.fileId) {
      // TODO (T3): delete the blob via storage.delete() once the Blob
      // store exists — soft-deleting the File row orphans the blob
      // until then.
      await tx.file.update({ where: { id: note.fileId }, data: { deletedAt: new Date() } })
    }
  })
  await writeAudit({
    collegeId: scope.collegeId,
    actorId: ctx.user.id,
    action: 'NOTE_DELETED',
    entityType: 'Note',
    entityId: note.id,
  })
  revalidatePath('/notes')
  return { ok: true, message: 'Note deleted.' }
}
