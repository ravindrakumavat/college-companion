'use server'

import { headers } from 'next/headers'
import { z } from 'zod'
import bcrypt from 'bcryptjs'

import { prisma } from '@/lib/prisma'
import { BCRYPT_COST } from '@/lib/auth'
import { requireCollegeAdmin, requireSuperAdmin } from '@/lib/auth-server'
import { writeAudit } from '@/lib/auth-lockout'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { createBurstLimiter } from '@/lib/rate-limit'
import {
  isHoneypotTripped,
  signupRequestSchema,
  slugifyCollegeName,
  uniqueSlug,
} from '@/lib/onboarding'
import { ensureDemoCollege } from '@/lib/demo-college'
import { createCollege } from '@/lib/actions/platform'

// Onboarding actions (Phase 5, E2).
//
// submitSignupRequest is the one deliberately public action in the
// app: college-level request only, manual approval always, students
// never self-register. Anti-abuse: honeypot field (bots get a fake
// success, nothing stored), per-IP + per-email burst limits, and a
// DB check refusing a second pending request from the same email.
// Everything else here requires super-admin or college-admin.

const ipLimiter = createBurstLimiter(5, 60 * 60 * 1000)
const emailLimiter = createBurstLimiter(3, 60 * 60 * 1000)

const SUCCESS_MESSAGE =
  'Thanks — your request is in. We review every college manually and will email you about the free pilot (one department, one term).'

export async function submitSignupRequest(formData: FormData): Promise<ActionResult> {
  // Honeypot first: pretend success, store nothing.
  if (isHoneypotTripped(formData.get('website'))) {
    return { ok: true, message: SUCCESS_MESSAGE }
  }
  const parsed = signupRequestSchema.safeParse({
    collegeName: formData.get('collegeName'),
    city: formData.get('city'),
    state: formData.get('state'),
    contactName: formData.get('contactName'),
    contactEmail: formData.get('contactEmail'),
    contactPhone: formData.get('contactPhone'),
    approxStudents: formData.get('approxStudents'),
    message: formData.get('message'),
  })
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? 'Check the form and try again.',
    }
  }
  const data = parsed.data
  const headerList = await headers()
  const ip =
    headerList.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    headerList.get('x-real-ip') ||
    'unknown'
  if (!ipLimiter.allow(ip) || !emailLimiter.allow(data.contactEmail)) {
    return {
      ok: false,
      message: 'Too many requests just now — wait a while and try again.',
    }
  }
  try {
    const pending = await prisma.collegeSignupRequest.findFirst({
      where: { contactEmail: data.contactEmail, status: 'PENDING' },
      select: { id: true },
    })
    if (pending) {
      return {
        ok: false,
        message:
          'A request from this email is already waiting for review — we will email you when it is decided.',
      }
    }
    await prisma.collegeSignupRequest.create({
      data: {
        collegeName: data.collegeName,
        city: data.city,
        state: data.state,
        contactName: data.contactName,
        contactEmail: data.contactEmail,
        contactPhone: data.contactPhone ?? null,
        approxStudents: data.approxStudents ?? null,
        message: data.message ?? null,
      },
    })
    return { ok: true, message: SUCCESS_MESSAGE }
  } catch (error) {
    console.error('Signup request failed:', error)
    return { ok: false, message: 'Could not send your request — try again.' }
  }
}

const decideSchema = z.object({
  requestId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
})

/** Approve: create the tenant through the existing platform path
 * (college + TRIALING subscription + first-admin invite), then link
 * the request. Pilot defaults: PLUS plan (complaints/notifications/
 * reports included), 1,000-student limit — super-admin can change
 * the plan afterwards in the tenant console. */
export async function approveSignupRequest(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  const parsed = decideSchema.safeParse({
    requestId: formData.get('requestId'),
    reason: formData.get('reason') ?? undefined,
  })
  if (!parsed.success) return { ok: false, message: 'Check the request and try again.' }
  const request = await prisma.collegeSignupRequest.findUnique({
    where: { id: parsed.data.requestId },
  })
  if (!request) return { ok: false, message: 'That request no longer exists.' }
  if (request.status !== 'PENDING') {
    return { ok: false, message: 'That request has already been decided.' }
  }
  const taken = new Set(
    (await prisma.college.findMany({ select: { slug: true } })).map((c) => c.slug),
  )
  const slug = uniqueSlug(slugifyCollegeName(request.collegeName), taken)
  const collegeForm = new FormData()
  collegeForm.set('name', request.collegeName)
  collegeForm.set('slug', slug)
  collegeForm.set('plan', 'PLUS')
  collegeForm.set('studentLimit', '1000')
  collegeForm.set('adminName', request.contactName)
  collegeForm.set('adminEmail', request.contactEmail)
  const created = await createCollege(collegeForm)
  if (!created.ok || !created.collegeId) {
    return { ok: false, message: created.message }
  }
  await prisma.college.update({
    where: { id: created.collegeId },
    data: { state: request.state },
  })
  await prisma.collegeSignupRequest.update({
    where: { id: request.id },
    data: {
      status: 'APPROVED',
      collegeId: created.collegeId,
      decidedById: ctx.user.id,
      decidedAt: new Date(),
      decisionReason: parsed.data.reason || null,
    },
  })
  await bestEffort('SIGNUP_REQUEST_APPROVED audit', () =>
    writeAudit({
      collegeId: created.collegeId as string,
      actorId: ctx.user.id,
      action: 'SIGNUP_REQUEST_APPROVED',
      entityType: 'CollegeSignupRequest',
      entityId: request.id,
      newValue: { collegeName: request.collegeName, slug },
    }),
  )
  return { ok: true, message: created.message }
}

export async function rejectSignupRequest(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  const parsed = decideSchema.safeParse({
    requestId: formData.get('requestId'),
    reason: formData.get('reason') ?? undefined,
  })
  if (!parsed.success || !parsed.data.reason) {
    return { ok: false, message: 'Give a short reason for rejecting this request.' }
  }
  const request = await prisma.collegeSignupRequest.findUnique({
    where: { id: parsed.data.requestId },
    select: { id: true, status: true, collegeName: true },
  })
  if (!request) return { ok: false, message: 'That request no longer exists.' }
  if (request.status !== 'PENDING') {
    return { ok: false, message: 'That request has already been decided.' }
  }
  await prisma.collegeSignupRequest.update({
    where: { id: request.id },
    data: {
      status: 'REJECTED',
      decisionReason: parsed.data.reason,
      decidedById: ctx.user.id,
      decidedAt: new Date(),
    },
  })
  await bestEffort('SIGNUP_REQUEST_REJECTED audit', () =>
    writeAudit({
      collegeId: null,
      actorId: ctx.user.id,
      action: 'SIGNUP_REQUEST_REJECTED',
      entityType: 'CollegeSignupRequest',
      entityId: request.id,
      newValue: { collegeName: request.collegeName, reason: parsed.data.reason },
    }),
  )
  return { ok: true, message: `Request from ${request.collegeName} rejected.` }
}

/** Terms acceptance from the setup checklist. Stored in college
 * settings JSON (merged, so unrelated settings saves keep it). */
export async function acceptTerms(): Promise<ActionResult> {
  const admin = await requireCollegeAdmin()
  if (!admin) return { ok: false, message: 'Only a college admin can accept the terms.' }
  const college = await prisma.college.findUnique({
    where: { id: admin.collegeId },
    select: { settings: true },
  })
  if (!college) return { ok: false, message: 'Your college could not be found.' }
  const raw =
    college.settings && typeof college.settings === 'object' && !Array.isArray(college.settings)
      ? (college.settings as Record<string, unknown>)
      : {}
  if (raw.termsAcceptedAt) {
    return { ok: true, message: 'Terms already accepted for your college.' }
  }
  const acceptedAt = new Date().toISOString()
  await prisma.college.update({
    where: { id: admin.collegeId },
    data: {
      settings: { ...raw, termsAcceptedAt: acceptedAt, termsAcceptedBy: admin.user.id },
    },
  })
  await bestEffort('TERMS_ACCEPTED audit', () =>
    writeAudit({
      collegeId: admin.collegeId,
      actorId: admin.user.id,
      action: 'TERMS_ACCEPTED',
      entityType: 'College',
      entityId: admin.collegeId,
      newValue: { termsAcceptedAt: acceptedAt },
    }),
  )
  return { ok: true, message: 'Terms accepted — thank you.' }
}

/** One-click demo reset. Super-admin only, and the tenant must be
 * flagged isDemo (checked here and again inside the wipe). Demo
 * login accounts are preserved; everything else in the demo tenant
 * is wiped and reseeded with fake data. */
export async function resetDemoCollege(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  const collegeId = formData.get('collegeId')
  if (typeof collegeId !== 'string' || !collegeId) {
    return { ok: false, message: 'Missing college.' }
  }
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { id: true, isDemo: true, name: true },
  })
  if (!college) return { ok: false, message: 'That college no longer exists.' }
  if (!college.isDemo) {
    return {
      ok: false,
      message: 'Refused: that college is not the demo tenant. Reset only works on demo data.',
    }
  }
  try {
    // Placeholder hash for any demo account recreated by the reseed;
    // preserved accounts keep their existing password.
    const placeholderHash = await bcrypt.hash(crypto.randomUUID(), BCRYPT_COST)
    await ensureDemoCollege(prisma, placeholderHash)
  } catch (error) {
    console.error('Demo reset failed:', error)
    return { ok: false, message: 'Demo reset failed — check the server logs and try again.' }
  }
  await bestEffort('DEMO_COLLEGE_RESET audit', () =>
    writeAudit({
      collegeId: college.id,
      actorId: ctx.user.id,
      action: 'DEMO_COLLEGE_RESET',
      entityType: 'College',
      entityId: college.id,
      newValue: { name: college.name },
    }),
  )
  return { ok: true, message: 'Demo college reset to its seeded example data.' }
}
