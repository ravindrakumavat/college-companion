'use server'

import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { writeAudit } from '@/lib/auth-lockout'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { impersonationMarker, requireCollegeAdmin, requireSuperAdmin } from '@/lib/auth-server'

// Feature-request actions (Phase 6, F2). College admins submit for
// their own college only; super-admin can log requests from calls/
// demos (optionally tagged to a college) and change statuses.
// Status changes are audited; submissions are audited too so the
// log's provenance is never in doubt.

const requestSchema = z.object({
  title: z.string().trim().min(4).max(140),
  description: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.string().trim().max(2000).optional(),
  ),
})

const platformRequestSchema = requestSchema.extend({
  collegeId: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.string().min(1).optional(),
  ),
  requestedBy: z.string().trim().min(2).max(140),
})

const statusSchema = z.object({
  requestId: z.string().min(1),
  status: z.enum(['NEW', 'PLANNED', 'BUILT', 'DECLINED']),
})

export async function submitFeatureRequest(formData: FormData): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'Only a college admin can submit feature requests.' }
  try {
    const parsed = requestSchema.safeParse({
      title: formData.get('title'),
      description: formData.get('description'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'Give the request a short title (4–140 characters).' }
    }
    const created = await prisma.featureRequest.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        collegeId: admin.collegeId,
        requestedBy: admin.user.name,
        requestedById: admin.user.id,
      },
    })
    await bestEffort('feature request audit', () =>
      writeAudit({
        collegeId: admin.collegeId,
        actorId: admin.user.id,
        action: 'FEATURE_REQUEST_SUBMITTED',
        entityType: 'FeatureRequest',
        entityId: created.id,
        newValue: { title: created.title },
        impersonation: impersonationMarker(admin),
      }),
    )
    return {
      ok: true,
      message: 'Request logged. We build what multiple colleges need — thanks for telling us.',
    }
  } catch (error) {
    console.error('submitFeatureRequest failed:', error)
    return { ok: false, message: 'Could not log the request. Try again.' }
  }
}

export async function createPlatformFeatureRequest(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const parsed = platformRequestSchema.safeParse({
      title: formData.get('title'),
      description: formData.get('description'),
      collegeId: formData.get('collegeId'),
      requestedBy: formData.get('requestedBy'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'Check the title and who asked for it, and try again.' }
    }
    if (parsed.data.collegeId) {
      const college = await prisma.college.findUnique({
        where: { id: parsed.data.collegeId },
        select: { id: true },
      })
      if (!college) return { ok: false, message: 'That college no longer exists.' }
    }
    const created = await prisma.featureRequest.create({
      data: {
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        collegeId: parsed.data.collegeId ?? null,
        requestedBy: parsed.data.requestedBy,
        requestedById: ctx.user.id,
      },
    })
    await bestEffort('feature request audit', () =>
      writeAudit({
        collegeId: created.collegeId,
        actorId: ctx.user.id,
        action: 'FEATURE_REQUEST_SUBMITTED',
        entityType: 'FeatureRequest',
        entityId: created.id,
        newValue: { title: created.title, requestedBy: created.requestedBy },
      }),
    )
    return { ok: true, message: 'Feature request logged.' }
  } catch (error) {
    console.error('createPlatformFeatureRequest failed:', error)
    return { ok: false, message: 'Could not log the request. Try again.' }
  }
}

export async function setFeatureRequestStatus(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const parsed = statusSchema.safeParse({
      requestId: formData.get('requestId'),
      status: formData.get('status'),
    })
    if (!parsed.success) return { ok: false, message: 'Pick a valid status.' }
    const existing = await prisma.featureRequest.findUnique({
      where: { id: parsed.data.requestId },
      select: { id: true, collegeId: true, status: true, title: true },
    })
    if (!existing) return { ok: false, message: 'That request no longer exists.' }
    if (existing.status === parsed.data.status) {
      return { ok: true, message: `Already ${parsed.data.status.toLowerCase()}.` }
    }
    await prisma.featureRequest.update({
      where: { id: existing.id },
      data: { status: parsed.data.status },
    })
    await bestEffort('feature request status audit', () =>
      writeAudit({
        collegeId: existing.collegeId,
        actorId: ctx.user.id,
        action: 'FEATURE_REQUEST_STATUS_CHANGED',
        entityType: 'FeatureRequest',
        entityId: existing.id,
        previousValue: { status: existing.status },
        newValue: { status: parsed.data.status, title: existing.title },
      }),
    )
    return { ok: true, message: `Marked ${parsed.data.status.toLowerCase()}.` }
  } catch (error) {
    console.error('setFeatureRequestStatus failed:', error)
    return { ok: false, message: 'Could not update the status. Try again.' }
  }
}
