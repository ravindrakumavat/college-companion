'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { Prisma } from '@prisma/client'

import { requireAuth, impersonationMarker } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { getCollegeSettings, complaintSlaDueAt, lateGraceMs } from '@/lib/college-settings'
import { isLateSubmission } from '@/lib/submissions'
import { checkCollegeStorageQuota } from '@/lib/files/quota'
import { scanUploadedFile } from '@/lib/files/scan'
import {
  FILE_LIMITS,
  PLACEHOLDER_STORAGE_KEY_PREFIX,
  StorageNotConfiguredError,
  deleteBlobBestEffort,
  getFileStorage,
  noteTypeFromMime,
  validateUploadContent,
} from '@/lib/files/storage'
import { fileFrom } from '@/lib/form-data'
import { notify, notifyCollegeAdmins } from '@/lib/notifications'
import { prisma } from '@/lib/prisma'
import { getStudentScope } from '@/lib/student-data'
import { featureGateError, readOnlyError } from '@/lib/subscription'

import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'

// Student Server Actions (Phase 1, T2). Every action re-verifies the
// session and the caller's enrolment against the database — the client
// is never trusted. Every input goes through Zod. Every result is
// { ok, message } so the UI can show it as-is.
//
// File uploads go through the storage abstraction (see
// src/lib/files/storage.ts): Vercel Blob when BLOB_READ_WRITE_TOKEN
// is set, otherwise an honest "not available yet" message — never
// faked with in-memory or local-disk storage. Uploads are quota-
// checked per college and scan-stepped (no provider yet: files stay
// UNSCANNED) in T3.

// ---------------------------------------------------------------------------
// Assignments — submit (with deadline, late and resubmission rules).
// ---------------------------------------------------------------------------

const submitSchema = z.object({
  assignmentId: z.string().min(1),
  note: z.string().trim().max(500).optional(),
})

export async function submitAssignment(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
    const parsed = submitSchema.safeParse({
      assignmentId: formData.get('assignmentId'),
      note: formData.get('note') ?? undefined,
    })
    if (!parsed.success) return { ok: false, message: 'That submission looks incomplete.' }
    const scope = await getStudentScope(ctx)
    if (!scope) return { ok: false, message: 'Your enrolment could not be found.' }
    // Lapsed subscription = read-only (E1).
    const roError = await readOnlyError(scope.collegeId)
    if (roError) return { ok: false, message: roError }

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
          select: {
            id: true,
            grade: { select: { released: true } },
            file: { select: { id: true, storageKey: true, sizeBytes: true } },
          },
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
    const graceMs = lateGraceMs(settings)
    const now = new Date()
    const isLate = isLateSubmission(now, assignment.dueDate, graceMs)
    if (isLate && !assignment.allowLate) {
      return { ok: false, message: 'The deadline for that assignment has passed.' }
    }

    const file = fileFrom(formData, 'file')
    if (!file) return { ok: false, message: 'Attach a file to submit.' }
    const fileError = await validateUploadContent(file, FILE_LIMITS.submissionMimeTypes)
    if (fileError) return { ok: false, message: fileError }
    // On a resubmission the superseded file's bytes are still counted
    // as live here (its row is soft-deleted inside the transaction
    // below), so the quota check deducts them: used − old + new must
    // fit. A seeded placeholder file (demo/ key) never counted — the
    // quota sum already excludes it — so it deducts nothing.
    const oldFile = existing?.file ?? null
    const supersededBytes =
      oldFile && !oldFile.storageKey.startsWith(PLACEHOLDER_STORAGE_KEY_PREFIX)
        ? oldFile.sizeBytes
        : 0
    const quotaError = await checkCollegeStorageQuota(scope.collegeId, file.size - supersededBytes)
    if (quotaError) return { ok: false, message: quotaError }

    const storage = getFileStorage()
    let storageKey: string
    try {
      const ref = await storage.upload({
        collegeId: scope.collegeId,
        ownerId: ctx.user.id,
        kind: 'submissions',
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
            visibility: 'PRIVATE',
            subjectId: assignment.subjectId,
          },
        })
        if (existing) {
          // Resubmission supersedes the old file: the unreleased grade
          // was for that file, so it is cleared (soft-deleted, never
          // hard-deleted) and the teacher re-grades the new submission.
          // The superseded File row is soft-deleted too, and its blob is
          // removed after the transaction commits (best-effort: a blob
          // that is already gone must not fail the resubmission).
          await tx.grade.updateMany({
            where: { submissionId: existing.id, released: false, deletedAt: null },
            data: { deletedAt: now },
          })
          if (oldFile) {
            await tx.file.update({ where: { id: oldFile.id }, data: { deletedAt: now } })
          }
          const submission = await tx.submission.update({
            where: { id: existing.id },
            data: { fileId: fileRow.id, note, isLate, submittedAt: now },
          })
          return { submission, fileRow }
        }
        const submission = await tx.submission.create({
          data: {
            collegeId: scope.collegeId,
            assignmentId: assignment.id,
            studentId: ctx.user.id,
            fileId: fileRow.id,
            note,
            isLate,
          },
        })
        return { submission, fileRow }
      })
      .catch(async (error) => {
        // The upload already happened, so a failed transaction would
        // orphan the new blob (no File row, invisible to the quota,
        // never deleted). Remove it; the failure itself is a plain
        // failure result, never an unhandled throw.
        console.error('Assignment submission failed:', error)
        await deleteBlobBestEffort(storage, storageKey)
        return null
      })
    if (!result) return { ok: false, message: 'Submission failed — try again.' }
    const { submission, fileRow } = result

    // Scan step (best-effort, never fails the submission) and cleanup
    // of the superseded blob. Both run after the transaction commits.
    await scanUploadedFile(fileRow.id)
    if (oldFile) await deleteBlobBestEffort(storage, oldFile.storageKey)

    await bestEffort('Submission audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: existing ? 'SUBMISSION_RESUBMITTED' : 'SUBMISSION_CREATED',
        entityType: 'Submission',
        entityId: submission.id,
      }),
    )
    await bestEffort('Submission notification', () =>
      notify({
        collegeId: scope.collegeId,
        userId: ctx.user.id,
        title: existing ? 'Assignment resubmitted' : 'Assignment submitted',
        body: `"${assignment.title}" was ${isLate ? 'submitted late' : 'submitted'}.`,
        type: 'ASSIGNMENT',
        relatedId: assignment.id,
      }),
    )

    revalidatePath('/assignments')
    revalidatePath('/dashboard')
    return {
      ok: true,
      message: isLate ? 'Submitted — marked late.' : 'Submitted.',
    }
  } catch (error) {
    console.error('Assignment submission failed:', error)
    return { ok: false, message: 'Submission failed — try again.' }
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
  try {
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
    // Plan gate (E1): complaints are a Plus feature; lapsed = read-only.
    const gateError = await featureGateError(scope.collegeId, 'complaints')
    if (gateError) return { ok: false, message: gateError }

    // A4: the college's enabled categories and per-category SLA.
    // Filing under a disabled category is refused with the spec's
    // message; slaDueAt is set at filing (createdAt + the category's
    // SLA hours) so the queue never has to guess when it is due.
    const settings = await getCollegeSettings(scope.collegeId)
    if (!settings.complaintCategoriesEnabled.includes(parsed.data.category)) {
      return { ok: false, message: 'That category is not open for complaints right now.' }
    }
    const slaDueAt = complaintSlaDueAt(new Date(), parsed.data.category, settings)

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
            slaDueAt,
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

    await bestEffort('Complaint audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_FILED',
        entityType: 'Complaint',
        entityId: complaint.id,
        newValue: { complaintNumber: complaint.complaintNumber },
      }),
    )
    await bestEffort('Complaint notification', () =>
      notifyCollegeAdmins({
        collegeId: scope.collegeId,
        title: `New complaint ${complaint.complaintNumber}`,
        body: parsed.data.subject,
        type: 'COMPLAINT',
        relatedId: complaint.id,
        event: 'complaintUpdated',
      }),
    )

    revalidatePath('/complaints')
    return { ok: true, message: `Complaint ${complaint.complaintNumber} filed.` }
  } catch (error) {
    console.error('Complaint filing failed:', error)
    return { ok: false, message: 'Could not file the complaint — try again.' }
  }
}

const replySchema = z.object({
  complaintId: z.string().min(1),
  body: z.string().trim().min(1).max(1000),
})

export async function addComplaintReply(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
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

    await bestEffort('Complaint reply audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_REPLIED',
        entityType: 'Complaint',
        entityId: complaint.id,
        newValue: { complaintNumber: complaint.complaintNumber },
      }),
    )
    await bestEffort('Complaint reply notification', () =>
      notifyCollegeAdmins({
        collegeId: scope.collegeId,
        title: `New reply on ${complaint.complaintNumber}`,
        body: parsed.data.body.slice(0, 140),
        type: 'COMPLAINT',
        relatedId: complaint.id,
        event: 'complaintUpdated',
      }),
    )

    revalidatePath('/complaints')
    return { ok: true, message: 'Reply added.' }
  } catch (error) {
    console.error('Complaint reply failed:', error)
    return { ok: false, message: 'Could not add the reply — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Notifications — read state.
// ---------------------------------------------------------------------------

const notificationSchema = z.object({ notificationId: z.string().min(1) })

export async function markNotificationRead(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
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
  } catch (error) {
    console.error('Marking notification read failed:', error)
    return { ok: false, message: 'Could not update the notification — try again.' }
  }
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
    if (!ctx.collegeId) return { ok: false, message: 'Your college could not be found.' }
    await prisma.notification.updateMany({
      where: { collegeId: ctx.collegeId, userId: ctx.user.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    })
    revalidatePath('/notifications')
    return { ok: true, message: 'All notifications marked as read.' }
  } catch (error) {
    console.error('Marking all notifications read failed:', error)
    return { ok: false, message: 'Could not update notifications — try again.' }
  }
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
  try {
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
    await bestEffort('Profile audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'PROFILE_UPDATED',
        entityType: 'User',
        entityId: ctx.user.id,
        newValue: { phone: parsed.data.phone ?? null },
      }),
    )
    revalidatePath('/profile')
    return { ok: true, message: 'Profile updated.' }
  } catch (error) {
    console.error('Profile update failed:', error)
    return { ok: false, message: 'Could not update your profile — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Notes — upload (pending Blob) and delete (own notes only).
// ---------------------------------------------------------------------------

const noteUploadSchema = z.object({
  title: z.string().trim().min(2).max(120),
  subjectId: z.string().min(1),
  visibility: z.enum(['SECTION', 'SUBJECT', 'PRIVATE']),
})

export async function uploadNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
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
      // This action's contract is { ok, message } — an upload failure
      // is a plain failure result, never an unhandled throw.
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
            // Section-visible notes go to the primary section: a student
            // in two sections picks one audience by uploading per section
            // is Phase 2 work, not a silent widening to both.
            sectionId: parsed.data.visibility === 'SECTION' ? scope.sectionId : null,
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
        // orphan the new blob (no File row, invisible to the quota,
        // never deleted). Remove it; the failure itself is a plain
        // failure result, never an unhandled throw.
        console.error('Note upload failed:', error)
        await deleteBlobBestEffort(storage, storageKey)
        return null
      })
    if (!result) return { ok: false, message: 'Note upload failed — try again.' }
    const { note, fileRow } = result

    // Scan step (best-effort, never fails the upload).
    await scanUploadedFile(fileRow.id)

    await bestEffort('Note audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'NOTE_UPLOADED',
        entityType: 'Note',
        entityId: note.id,
        newValue: { title: parsed.data.title },
      }),
    )
    revalidatePath('/notes')
    return { ok: true, message: 'Note uploaded.' }
  } catch (error) {
    console.error('Note upload failed:', error)
    return { ok: false, message: 'Note upload failed — try again.' }
  }
}

const deleteNoteSchema = z.object({ noteId: z.string().min(1) })

export async function deleteNote(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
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
      select: { id: true, fileId: true, file: { select: { storageKey: true } } },
    })
    if (!note) return { ok: false, message: 'You can only delete notes you uploaded.' }

    await prisma.$transaction(async (tx) => {
      await tx.note.update({ where: { id: note.id }, data: { deletedAt: new Date() } })
      if (note.fileId) {
        await tx.file.update({ where: { id: note.fileId }, data: { deletedAt: new Date() } })
      }
    })
    // The blob goes with the soft-deleted File row. Best-effort: a
    // blob that is already gone (or was never stored) must not fail
    // the delete.
    if (note.file) await deleteBlobBestEffort(getFileStorage(), note.file.storageKey)
    await bestEffort('Note deletion audit', () =>
      writeAudit({
        collegeId: scope.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'NOTE_DELETED',
        entityType: 'Note',
        entityId: note.id,
      }),
    )
    revalidatePath('/notes')
    return { ok: true, message: 'Note deleted.' }
  } catch (error) {
    console.error('Note deletion failed:', error)
    return { ok: false, message: 'Could not delete the note — try again.' }
  }
}
