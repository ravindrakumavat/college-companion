'use server'

import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { impersonationMarker, requireAuth, requireCollegeAdmin } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { anonymisedUserFields } from '@/lib/privacy'

// Data-subject workflow (Phase 4, D3): deletion requests are tracked
// rows (DataRequest), reviewed by a college admin of the SAME
// college. The platform super-admin cannot decide them. Fulfilment
// anonymises the user and revokes credentials/sessions; attendance,
// grades and complaints rows are preserved (never-hard-delete rule)
// and become unattributable. Exports are self-serve downloads
// (/api/me/export) recorded as already-fulfilled EXPORT rows.

export type MyDataRequest = {
  id: string
  type: 'EXPORT' | 'DELETE'
  status: 'PENDING' | 'FULFILLED' | 'REJECTED'
  decisionReason: string | null
  createdAt: string
  decidedAt: string | null
}

/** The signed-in user's own requests, for the Settings status line. */
export async function getMyDataRequests(): Promise<MyDataRequest[]> {
  const ctx = await requireAuth()
  const rows = await prisma.dataRequest.findMany({
    where: { userId: ctx.user.id },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: {
      id: true,
      type: true,
      status: true,
      decisionReason: true,
      createdAt: true,
      decidedAt: true,
    },
  })
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
  }))
}

export async function requestAccountDeletion(): Promise<ActionResult> {
  const ctx = await requireAuth()
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot request deletion during a support session.' }
  }
  if (!ctx.collegeId) {
    return {
      ok: false,
      message:
        'Deletion requests are reviewed by your college admin; platform accounts cannot use this.',
    }
  }
  try {
    const existing = await prisma.dataRequest.findFirst({
      where: { userId: ctx.user.id, type: 'DELETE', status: 'PENDING' },
      select: { id: true },
    })
    if (existing) {
      return { ok: true, message: 'You already have a deletion request awaiting review.' }
    }
    const request = await prisma.dataRequest.create({
      data: { collegeId: ctx.collegeId, userId: ctx.user.id, type: 'DELETE' },
      select: { id: true },
    })
    await bestEffort('audit ACCOUNT_DELETION_REQUESTED', () =>
      writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'ACCOUNT_DELETION_REQUESTED',
        entityType: 'DataRequest',
        entityId: request.id,
        newValue: { requestedAt: new Date().toISOString() },
      }),
    )
    const collegeId = ctx.collegeId
    await bestEffort('Deletion-request notification', async () => {
      const admins = await prisma.user.findMany({
        where: {
          collegeId,
          isActive: true,
          roles: { some: { role: 'COLLEGE_ADMIN' } },
        },
        select: { id: true },
      })
      if (admins.length > 0) {
        await prisma.notification.createMany({
          data: admins.map((a) => ({
            collegeId,
            userId: a.id,
            title: 'Account deletion requested',
            body: `${ctx.user.name} (${ctx.user.email}) asked for their account to be deleted. Review it under Admin → Data requests. Academic records held by the college are preserved in anonymised form.`,
            type: 'SYSTEM' as const,
          })),
        })
      }
    })
    return {
      ok: true,
      message:
        'Request recorded. A college admin will review it — nothing is deleted yet. You can track it here in Settings.',
    }
  } catch (error) {
    console.error('requestAccountDeletion failed:', error)
    return { ok: false, message: 'Could not record the request. Try again later.' }
  }
}

const decideSchema = z.object({
  requestId: z.string().min(1),
  decision: z.enum(['FULFILLED', 'REJECTED']),
  reason: z.string().trim().max(1000).optional(),
})

/** College-admin decision on a deletion request. Tenant-scoped:
 * the request must belong to the admin's college, so a super-admin
 * (no college) can never reach this. Fulfilment is one transaction:
 * anonymise + revoke credentials/sessions/TOTP/push + mark decided. */
export async function decideDataRequest(input: unknown): Promise<ActionResult> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) return { ok: false, message: 'Only a college admin can decide data requests.' }
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot decide data requests during a support session.' }
  }
  const parsed = decideSchema.safeParse(input)
  if (!parsed.success) return { ok: false, message: 'That decision looks invalid.' }
  const { requestId, decision } = parsed.data
  const reason = parsed.data.reason?.trim() || null
  if (decision === 'REJECTED' && !reason) {
    return { ok: false, message: 'A reason is required when rejecting a request.' }
  }

  try {
    const request = await prisma.dataRequest.findFirst({
      where: { id: requestId, collegeId: ctx.collegeId, type: 'DELETE' },
      select: { id: true, userId: true, status: true },
    })
    if (!request) return { ok: false, message: 'Request not found in your college.' }
    if (request.status !== 'PENDING') {
      return { ok: false, message: 'This request has already been decided.' }
    }
    if (request.userId === ctx.user.id) {
      return { ok: false, message: 'You cannot decide your own deletion request.' }
    }

    const now = new Date()
    if (decision === 'REJECTED') {
      await prisma.dataRequest.update({
        where: { id: request.id },
        data: {
          status: 'REJECTED',
          decisionReason: reason,
          decidedById: ctx.user.id,
          decidedAt: now,
        },
      })
    } else {
      await prisma.$transaction([
        prisma.user.update({
          where: { id: request.userId },
          data: anonymisedUserFields(request.userId, now),
        }),
        prisma.session.deleteMany({ where: { userId: request.userId } }),
        prisma.account.deleteMany({ where: { userId: request.userId } }),
        prisma.twoFactor.deleteMany({ where: { userId: request.userId } }),
        prisma.pushSubscription.deleteMany({ where: { userId: request.userId } }),
        prisma.dataRequest.update({
          where: { id: request.id },
          data: {
            status: 'FULFILLED',
            decisionReason: reason,
            decidedById: ctx.user.id,
            decidedAt: now,
          },
        }),
      ])
    }

    await bestEffort('audit DATA_REQUEST_DECIDED', () =>
      writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action:
          decision === 'FULFILLED' ? 'ACCOUNT_DELETION_FULFILLED' : 'ACCOUNT_DELETION_REJECTED',
        entityType: 'DataRequest',
        entityId: request.id,
        newValue: { targetUserId: request.userId, reason },
      }),
    )
    return {
      ok: true,
      message:
        decision === 'FULFILLED'
          ? 'Deletion fulfilled: account anonymised, sign-in revoked, academic records preserved without identity.'
          : 'Request rejected with your reason recorded.',
    }
  } catch (error) {
    console.error('decideDataRequest failed:', error)
    return { ok: false, message: 'Could not record the decision. Try again later.' }
  }
}
