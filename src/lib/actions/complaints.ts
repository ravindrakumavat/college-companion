'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'

import { impersonationMarker, requireRole } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { prisma } from '@/lib/prisma'
import { notify } from '@/lib/notifications'
import { loadComplaintForStaff } from '@/lib/complaints'

import type { ActionResult } from '@/lib/action-result'
import { bestEffort } from '@/lib/action-result'
import type { ComplaintStatus } from '@prisma/client'

// Staff complaint actions (Phase 2, A4). Every action re-verifies the
// session and the caller's right to touch THIS complaint against the
// database — the client is never trusted. Every input goes through
// Zod. Every result is { ok, message } so the UI can show it as-is.
//
// Who may do what (spec A4, enforced again in loadComplaintForStaff):
// - Admin (own college): everything.
// - HoD: their department's complaints (through the raiser) — status,
//   priority, replies, assignment.
// - Assigned faculty: status, priority, replies on their complaints.
// - A plain faculty member who is not the assignee sees nothing.
// - The student who filed it can never change status or assign
//   (Phase 1 rule, unchanged).
//
// Audit: status changes, assignments and escalations write AuditLog
// rows (COMPLAINT_STATUS_CHANGED / COMPLAINT_ASSIGNED /
// COMPLAINT_ESCALATED — the last in complaints.ts, where escalation
// runs). Replies and priority changes are ComplaintHistory rows, not
// AuditLog rows: replies are content, not access changes, and the
// spec records the priority change in history with the mapping
// "Priority changed to X". The history is the dispute record; the
// AuditLog is the access record.

function statusLabel(status: ComplaintStatus): string {
  return status === 'IN_PROGRESS' ? 'in progress' : status.toLowerCase()
}

function revalidateComplaintPaths(): void {
  revalidatePath('/admin/complaints')
  revalidatePath('/faculty/complaints')
  revalidatePath('/complaints')
}

// ---------------------------------------------------------------------------
// Assign — admin and HoD only. Assignable to any FACULTY/HOD user of
// the college. Re-assignment is allowed and is a history row.
// ---------------------------------------------------------------------------

const assignSchema = z.object({
  complaintId: z.string().min(1),
  assigneeId: z.string().min(1),
})

export async function assignComplaint(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = assignSchema.safeParse({
      complaintId: formData.get('complaintId'),
      assigneeId: formData.get('assigneeId'),
    })
    if (!parsed.success) return { ok: false, message: 'Choose who to assign this to.' }

    const complaint = await loadComplaintForStaff(ctx, parsed.data.complaintId)
    if (!complaint) return { ok: false, message: 'That complaint is not available to you.' }
    if (!complaint.canAssign) {
      return { ok: false, message: 'Only an admin or the department head can assign complaints.' }
    }

    const assignee = await prisma.user.findFirst({
      where: {
        id: parsed.data.assigneeId,
        collegeId: complaint.collegeId,
        isActive: true,
        roles: { some: { role: { in: ['FACULTY', 'HOD'] } } },
      },
      select: { id: true, name: true },
    })
    if (!assignee) {
      return { ok: false, message: 'That person cannot take complaints — pick faculty or an HoD.' }
    }
    if (assignee.id === complaint.assignedToId) {
      return { ok: false, message: `${assignee.name} is already assigned to this complaint.` }
    }

    const wasAssigned = complaint.assignedToId !== null
    await prisma.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: complaint.id },
        data: { assignedToId: assignee.id },
      })
      await tx.complaintHistory.create({
        data: {
          collegeId: complaint.collegeId,
          complaintId: complaint.id,
          actorId: ctx.user.id,
          action: 'ASSIGNED',
          note: wasAssigned ? `Reassigned to ${assignee.name}` : `Assigned to ${assignee.name}`,
        },
      })
    })

    await bestEffort('COMPLAINT_ASSIGNED audit', () =>
      writeAudit({
        collegeId: complaint.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_ASSIGNED',
        entityType: 'Complaint',
        entityId: complaint.id,
        previousValue: {
          assignedToId: complaint.assignedToId,
          assignedToName: complaint.assignedToName,
        },
        newValue: { assignedToId: assignee.id, assignedToName: assignee.name },
      }),
    )
    await bestEffort('Complaint assignment notification', () =>
      notify({
        collegeId: complaint.collegeId,
        userId: assignee.id,
        title: `Complaint ${complaint.complaintNumber} assigned to you`,
        body: complaint.subject,
        type: 'COMPLAINT',
        relatedId: complaint.id,
        event: 'complaintUpdated',
      }),
    )

    revalidateComplaintPaths()
    return { ok: true, message: `Assigned to ${assignee.name}.` }
  } catch (error) {
    console.error('assignComplaint failed:', error)
    return { ok: false, message: 'Could not assign the complaint — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Status workflow: OPEN → IN_PROGRESS → RESOLVED → CLOSED. RESOLVED
// may also reopen to IN_PROGRESS. Nothing else is allowed — in
// particular CLOSED is terminal and OPEN cannot jump to RESOLVED.
// The refused message names the allowed transitions.
// ---------------------------------------------------------------------------

const ALLOWED_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  OPEN: ['IN_PROGRESS'],
  IN_PROGRESS: ['RESOLVED'],
  RESOLVED: ['CLOSED', 'IN_PROGRESS'],
  CLOSED: [],
}

const changeStatusSchema = z.object({
  complaintId: z.string().min(1),
  toStatus: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
})

export async function changeComplaintStatus(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = changeStatusSchema.safeParse({
      complaintId: formData.get('complaintId'),
      toStatus: formData.get('toStatus'),
    })
    if (!parsed.success) return { ok: false, message: 'That status change looks incomplete.' }

    const complaint = await loadComplaintForStaff(ctx, parsed.data.complaintId)
    if (!complaint) return { ok: false, message: 'That complaint is not available to you.' }
    if (!complaint.canAct) {
      return { ok: false, message: 'You cannot change the status of this complaint.' }
    }

    const from = complaint.status
    const to = parsed.data.toStatus
    const allowed = ALLOWED_TRANSITIONS[from]
    if (!allowed.includes(to)) {
      const allowedText =
        allowed.length === 0
          ? 'no further changes — it is closed'
          : `only ${allowed.map(statusLabel).join(' or ')}`
      return {
        ok: false,
        message: `A ${statusLabel(from)} complaint allows ${allowedText}.`,
      }
    }

    // Which history action records the transition. The enum has
    // dedicated RESOLVED / CLOSED / REOPENED actions; the plain
    // forward step OPEN → IN_PROGRESS is STATUS_CHANGED.
    const historyAction =
      to === 'RESOLVED'
        ? 'RESOLVED'
        : to === 'CLOSED'
          ? 'CLOSED'
          : from === 'RESOLVED' && to === 'IN_PROGRESS'
            ? 'REOPENED'
            : 'STATUS_CHANGED'

    await prisma.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: complaint.id },
        data: { status: to },
      })
      await tx.complaintHistory.create({
        data: {
          collegeId: complaint.collegeId,
          complaintId: complaint.id,
          actorId: ctx.user.id,
          action: historyAction,
          fromStatus: from,
          toStatus: to,
        },
      })
    })

    await bestEffort('COMPLAINT_STATUS_CHANGED audit', () =>
      writeAudit({
        collegeId: complaint.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_STATUS_CHANGED',
        entityType: 'Complaint',
        entityId: complaint.id,
        previousValue: { status: from },
        newValue: { status: to, complaintNumber: complaint.complaintNumber },
      }),
    )
    if (to === 'RESOLVED' || to === 'CLOSED') {
      await bestEffort('Complaint resolution notification', () =>
        notify({
          collegeId: complaint.collegeId,
          userId: complaint.raisedById,
          title: `Your complaint ${complaint.complaintNumber} was ${statusLabel(to)}`,
          body: complaint.subject,
          type: 'COMPLAINT',
          relatedId: complaint.id,
          event: 'complaintUpdated',
        }),
      )
    }

    revalidateComplaintPaths()
    return {
      ok: true,
      message:
        to === 'IN_PROGRESS' && from === 'RESOLVED'
          ? 'Complaint reopened.'
          : `Complaint marked ${statusLabel(to)}.`,
    }
  } catch (error) {
    console.error('changeComplaintStatus failed:', error)
    return { ok: false, message: 'Could not change the status — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Priority — changeable by the same staff who may change status.
// Recorded as a history row, not an AuditLog row (see the header
// note): the ComplaintHistoryAction enum has no PRIORITY_CHANGED,
// and adding one is a schema change this slice does not need, so
// the change rides on STATUS_CHANGED with the mapping in the note.
// ---------------------------------------------------------------------------

const changePrioritySchema = z.object({
  complaintId: z.string().min(1),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
})

export async function changeComplaintPriority(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = changePrioritySchema.safeParse({
      complaintId: formData.get('complaintId'),
      priority: formData.get('priority'),
    })
    if (!parsed.success) return { ok: false, message: 'That priority change looks incomplete.' }

    const complaint = await loadComplaintForStaff(ctx, parsed.data.complaintId)
    if (!complaint) return { ok: false, message: 'That complaint is not available to you.' }
    if (!complaint.canAct) {
      return { ok: false, message: 'You cannot change the priority of this complaint.' }
    }
    if (complaint.priority === parsed.data.priority) {
      return { ok: false, message: `Priority is already ${parsed.data.priority.toLowerCase()}.` }
    }

    await prisma.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: complaint.id },
        data: { priority: parsed.data.priority },
      })
      await tx.complaintHistory.create({
        data: {
          collegeId: complaint.collegeId,
          complaintId: complaint.id,
          actorId: ctx.user.id,
          action: 'STATUS_CHANGED',
          note: `Priority changed to ${parsed.data.priority}`,
        },
      })
    })

    // Priority changes are history rows by A4 design, but S1 requires
    // every action taken during an impersonation session to be audited
    // with the marker — a history row alone attributes the change to
    // the target with no way to tell support did it (same precedent
    // as COMPLAINT_REPLIED on the student reply, S1 fix round).
    await bestEffort('Complaint priority audit', () =>
      writeAudit({
        collegeId: complaint.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_PRIORITY_CHANGED',
        entityType: 'Complaint',
        entityId: complaint.id,
        previousValue: { priority: complaint.priority },
        newValue: { priority: parsed.data.priority, complaintNumber: complaint.complaintNumber },
      }),
    )

    revalidateComplaintPaths()
    return { ok: true, message: `Priority set to ${parsed.data.priority.toLowerCase()}.` }
  } catch (error) {
    console.error('changeComplaintPriority failed:', error)
    return { ok: false, message: 'Could not change the priority — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Staff reply / internal note. Staff replies are student-visible by
// default; internal notes are staff-only (isInternal = true) and
// never reach the student thread. Staff may still add internal notes
// to a RESOLVED / CLOSED complaint, but a student-visible reply to
// one is refused — the student cannot reply back to a closed thread.
// ---------------------------------------------------------------------------

const staffReplySchema = z.object({
  complaintId: z.string().min(1),
  body: z.string().trim().min(1).max(1000),
  internal: z.enum(['true', 'false']),
})

export async function addStaffComplaintReply(formData: FormData): Promise<ActionResult> {
  const ctx = await requireRole(['FACULTY', 'HOD', 'COLLEGE_ADMIN'])
  try {
    const parsed = staffReplySchema.safeParse({
      complaintId: formData.get('complaintId'),
      body: formData.get('body'),
      internal: formData.get('internal'),
    })
    if (!parsed.success) return { ok: false, message: 'Write a reply first.' }

    const complaint = await loadComplaintForStaff(ctx, parsed.data.complaintId)
    if (!complaint) return { ok: false, message: 'That complaint is not available to you.' }
    if (!complaint.canAct) {
      return { ok: false, message: 'You cannot reply to this complaint.' }
    }

    const isInternal = parsed.data.internal === 'true'
    const isClosed = complaint.status === 'RESOLVED' || complaint.status === 'CLOSED'
    if (isClosed && !isInternal) {
      return {
        ok: false,
        message: 'That complaint is closed — only an internal note can be added.',
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.complaintReply.create({
        data: {
          collegeId: complaint.collegeId,
          complaintId: complaint.id,
          authorId: ctx.user.id,
          body: parsed.data.body,
          isInternal,
        },
      })
      await tx.complaintHistory.create({
        data: {
          collegeId: complaint.collegeId,
          complaintId: complaint.id,
          actorId: ctx.user.id,
          action: 'REPLY_ADDED',
          note: isInternal ? 'Internal note added' : null,
        },
      })
    })

    // Staff replies are history rows by A4 design, but S1 requires
    // every action taken during an impersonation session to be audited
    // with the marker — the student-side reply already writes
    // COMPLAINT_REPLIED (S1 fix round); the staff side had none
    // because A4 was unmerged at fix-round time. Mirrors it.
    await bestEffort('Complaint reply audit', () =>
      writeAudit({
        collegeId: complaint.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'COMPLAINT_REPLIED',
        entityType: 'Complaint',
        entityId: complaint.id,
        newValue: { complaintNumber: complaint.complaintNumber, isInternal },
      }),
    )

    if (!isInternal) {
      await bestEffort('Complaint reply notification', () =>
        notify({
          collegeId: complaint.collegeId,
          userId: complaint.raisedById,
          title: `New reply on ${complaint.complaintNumber}`,
          body: parsed.data.body.slice(0, 140),
          type: 'COMPLAINT',
          relatedId: complaint.id,
          event: 'complaintUpdated',
        }),
      )
    }

    revalidateComplaintPaths()
    return { ok: true, message: isInternal ? 'Internal note added.' : 'Reply sent to the student.' }
  } catch (error) {
    console.error('addStaffComplaintReply failed:', error)
    return { ok: false, message: 'Could not send the reply — try again.' }
  }
}
