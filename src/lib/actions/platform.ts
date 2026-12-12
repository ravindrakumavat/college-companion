'use server'

import { z } from 'zod'

import { prisma } from '@/lib/prisma'
import { writeAudit } from '@/lib/auth-lockout'
import { bestEffort, type ActionResult } from '@/lib/action-result'
import { requireSuperAdmin, requiresTwoFactor, requireAuth, loadSession } from '@/lib/auth-server'
import { createInvitedUser, sendInviteEmail } from '@/lib/invite'
import { notifyCollegeAdmins } from '@/lib/notifications'
import { parseCollegeSettings } from '@/lib/college-settings'
import type { Prisma } from '@prisma/client'
import { MAX_IMPERSONATION_MINUTES } from '@/lib/impersonation-constants'
import {
  createImpersonationSession,
  endImpersonationSession,
  getActiveImpersonationForSession,
  getActiveImpersonationForTarget,
  getCurrentSessionId,
  getCurrentSessionToken,
  restoreSuperAdminSession,
} from '@/lib/impersonation'

// Platform Server Actions (Phase 2, S1). Every action requires a real
// super-admin session (requireSuperAdmin: SUPER_ADMIN role, no college,
// never an impersonated session). Pages render the polite
// PlatformOnlyNotice instead — actions throw, and the client shows the
// generic error toast (the established pattern).

type PlatformResult = ActionResult & { redirectTo?: string; collegeId?: string }

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const DOMAIN_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/

// An empty text input arrives as '' — treat it as "no limit" (null),
// not as 0. A non-empty value must be a positive integer.
const optionalLimit = (max: number) =>
  z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.coerce.number().int().min(1).max(max).optional(),
  )

const createCollegeSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(SLUG_RE, 'Use lowercase letters, numbers and hyphens.'),
  domain: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : v),
    z.string().trim().toLowerCase().regex(DOMAIN_RE, 'Enter a valid domain.').optional(),
  ),
  plan: z.enum(['CORE', 'PLUS', 'PRO']),
  studentLimit: optionalLimit(100000),
  storageLimitMb: optionalLimit(102400),
  adminName: z.string().trim().min(2).max(100),
  adminEmail: z.email().trim().toLowerCase(),
})

const updatePlanSchema = z.object({
  collegeId: z.string().min(1),
  plan: z.enum(['CORE', 'PLUS', 'PRO']),
  studentLimit: optionalLimit(100000),
  storageLimitMb: optionalLimit(102400),
  // Phase 3, C1: the plan form now carries the AI inputs. aiEnabled
  // is the per-college kill switch; aiDailyCap may only lower the
  // hard 200/day college cap enforced in src/lib/ai/companion.ts —
  // the schema max keeps it from ever being stored above 200.
  aiEnabled: z.preprocess((v) => v === 'true' || v === true, z.boolean()),
  aiDailyCap: z.coerce.number().int().min(0).max(200),
})

const suspendSchema = z.object({
  collegeId: z.string().min(1),
  reason: z.string().trim().min(3).max(500),
})

const startImpersonationSchema = z.object({
  collegeId: z.string().min(1),
  targetUserId: z.string().min(1),
  reason: z.string().trim().min(10).max(500),
  durationMinutes: z.coerce.number().int().min(1).max(MAX_IMPERSONATION_MINUTES),
})

const collegeIdSchema = z.object({ collegeId: z.string().min(1) })

const impersonationIdSchema = z.object({ impersonationId: z.string().min(1) })

// ---------------------------------------------------------------------------
// Tenant creation
// ---------------------------------------------------------------------------

export async function createCollege(formData: FormData): Promise<PlatformResult> {
  const ctx = await requireSuperAdmin()
  try {
    const input = createCollegeSchema.safeParse({
      name: formData.get('name'),
      slug: formData.get('slug'),
      domain: formData.get('domain'),
      plan: formData.get('plan'),
      studentLimit: formData.get('studentLimit'),
      storageLimitMb: formData.get('storageLimitMb'),
      adminName: formData.get('adminName'),
      adminEmail: formData.get('adminEmail'),
    })
    if (!input.success) {
      return { ok: false, message: 'Check the college details and the first admin, and try again.' }
    }
    const data = input.data
    const slugTaken = await prisma.college.findUnique({
      where: { slug: data.slug },
      select: { id: true },
    })
    if (slugTaken) return { ok: false, message: `A college with slug ${data.slug} already exists.` }
    if (data.domain) {
      const domainTaken = await prisma.college.findUnique({
        where: { domain: data.domain },
        select: { id: true },
      })
      if (domainTaken) {
        return { ok: false, message: `A college with domain ${data.domain} already exists.` }
      }
    }
    // College + subscription first; the first admin is invited right
    // after. If the invite fails, the college is removed again — a
    // college with no admin cannot be set up, and there is no
    // "add an admin later" surface in this slice.
    const college = await prisma.$transaction(async (tx) => {
      const created = await tx.college.create({
        data: {
          name: data.name,
          slug: data.slug,
          domain: data.domain ?? null,
          status: 'TRIAL',
        },
      })
      await tx.subscription.create({
        data: {
          collegeId: created.id,
          plan: data.plan,
          status: 'TRIALING',
          studentLimit: data.studentLimit ?? null,
          storageLimitMb: data.storageLimitMb ?? null,
          aiEnabled: false,
          aiDailyCap: 100,
        },
      })
      return created
    })
    let admin: { id: string; email: string }
    try {
      admin = await createInvitedUser(college.id, {
        name: data.adminName,
        email: data.adminEmail,
        role: 'COLLEGE_ADMIN',
      })
    } catch (error) {
      // Compensating delete: the invite runs outside the
      // college+subscription transaction, so a failed invite removes
      // the college again. Either delete can fail on its own (a
      // subscription delete throwing must not skip the college
      // delete), so both are guarded — and the rollback is verified,
      // because a surviving college burns the slug and the next
      // retry would report "slug already exists".
      await prisma.subscription
        .deleteMany({ where: { collegeId: college.id } })
        .catch((rollbackError) => {
          console.error('College rollback: subscription delete failed:', rollbackError)
        })
      await prisma.college.delete({ where: { id: college.id } }).catch((rollbackError) => {
        console.error('College rollback: college delete failed:', rollbackError)
      })
      console.error('College creation failed at the admin invite:', error)
      const stranded = await prisma.college
        .findUnique({ where: { id: college.id }, select: { id: true } })
        .catch(() => null)
      if (stranded) {
        return {
          ok: false,
          message: `Could not create the college, and the partial college (slug ${data.slug}) could not be removed — delete it before retrying.`,
        }
      }
      return { ok: false, message: 'Could not create the college — try again.' }
    }
    // One audit entry for creation + invite (the spec's "one action").
    // The audit must not fail a college that already exists: log it
    // and still report the creation.
    await bestEffort('COLLEGE_CREATED audit', () =>
      writeAudit({
        collegeId: college.id,
        actorId: ctx.user.id,
        action: 'COLLEGE_CREATED',
        entityType: 'College',
        entityId: college.id,
        newValue: {
          name: data.name,
          slug: data.slug,
          plan: data.plan,
          studentLimit: data.studentLimit ?? null,
          storageLimitMb: data.storageLimitMb ?? null,
          adminEmail: data.adminEmail,
        },
      }),
    )
    // The activation email fails honestly without RESEND_API_KEY (the
    // Phase 1 rule) — the college exists, but its admin cannot sign in
    // until the invite is re-sent.
    try {
      await sendInviteEmail(admin.email)
    } catch {
      return {
        ok: true,
        message: `College ${data.name} created, but the activation email could not be sent — the college admin cannot sign in until the invite is re-sent.`,
        collegeId: college.id,
      }
    }
    return {
      ok: true,
      message: `College ${data.name} created and the admin invite sent to ${data.adminEmail}.`,
      collegeId: college.id,
    }
  } catch (error) {
    console.error('College creation failed:', error)
    return { ok: false, message: 'Could not create the college — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Plan + limits
// ---------------------------------------------------------------------------

export async function updatePlan(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const input = updatePlanSchema.safeParse({
      collegeId: formData.get('collegeId'),
      plan: formData.get('plan'),
      studentLimit: formData.get('studentLimit'),
      storageLimitMb: formData.get('storageLimitMb'),
      aiEnabled: formData.get('aiEnabled'),
      aiDailyCap: formData.get('aiDailyCap'),
    })
    if (!input.success) {
      return { ok: false, message: 'Check the plan and limits and try again.' }
    }
    const data = input.data
    const subscription = await prisma.subscription.findUnique({
      where: { collegeId: data.collegeId },
    })
    if (!subscription) {
      return { ok: false, message: 'This college has no subscription yet.' }
    }
    const previous = {
      plan: subscription.plan,
      studentLimit: subscription.studentLimit,
      storageLimitMb: subscription.storageLimitMb,
      aiEnabled: subscription.aiEnabled,
      aiDailyCap: subscription.aiDailyCap,
    }
    const next = {
      plan: data.plan,
      studentLimit: data.studentLimit ?? null,
      storageLimitMb: data.storageLimitMb ?? null,
      aiEnabled: data.aiEnabled,
      aiDailyCap: data.aiDailyCap,
    }
    await prisma.subscription.update({
      where: { id: subscription.id },
      data: next,
    })
    await bestEffort('PLAN_CHANGED audit', () =>
      writeAudit({
        collegeId: data.collegeId,
        actorId: ctx.user.id,
        action: 'PLAN_CHANGED',
        entityType: 'Subscription',
        entityId: subscription.id,
        previousValue: previous,
        newValue: next,
      }),
    )
    return { ok: true, message: 'Plan and limits updated.' }
  } catch (error) {
    console.error('Plan update failed:', error)
    return { ok: false, message: 'Could not update the plan — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Suspend / reactivate
// ---------------------------------------------------------------------------

export async function suspendCollege(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const input = suspendSchema.safeParse({
      collegeId: formData.get('collegeId'),
      reason: formData.get('reason'),
    })
    if (!input.success) {
      return { ok: false, message: 'A reason is required to suspend a college.' }
    }
    const college = await prisma.college.findUnique({
      where: { id: input.data.collegeId },
      select: { id: true, name: true, status: true },
    })
    if (!college) return { ok: false, message: 'That college no longer exists.' }
    if (college.status === 'SUSPENDED') {
      return { ok: false, message: 'Already suspended.' }
    }
    await prisma.college.update({
      where: { id: college.id },
      data: { status: 'SUSPENDED' },
    })
    await bestEffort('COLLEGE_SUSPENDED audit', () =>
      writeAudit({
        collegeId: college.id,
        actorId: ctx.user.id,
        action: 'COLLEGE_SUSPENDED',
        entityType: 'College',
        entityId: college.id,
        previousValue: { status: college.status },
        newValue: { status: 'SUSPENDED', reason: input.data.reason },
      }),
    )
    return {
      ok: true,
      message: `${college.name} is suspended — its users cannot sign in. Nothing was deleted.`,
    }
  } catch (error) {
    console.error('College suspension failed:', error)
    return { ok: false, message: 'Could not suspend the college — try again.' }
  }
}

export async function reactivateCollege(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const parsed = collegeIdSchema.safeParse({ collegeId: formData.get('collegeId') })
    if (!parsed.success) {
      return { ok: false, message: 'That college no longer exists.' }
    }
    const collegeId = parsed.data.collegeId
    const college = await prisma.college.findUnique({
      where: { id: collegeId },
      select: { id: true, name: true, status: true },
    })
    if (!college) return { ok: false, message: 'That college no longer exists.' }
    if (college.status !== 'SUSPENDED') {
      return { ok: false, message: 'That college is not suspended.' }
    }
    await prisma.college.update({
      where: { id: college.id },
      data: { status: 'ACTIVE' },
    })
    await bestEffort('COLLEGE_REACTIVATED audit', () =>
      writeAudit({
        collegeId: college.id,
        actorId: ctx.user.id,
        action: 'COLLEGE_REACTIVATED',
        entityType: 'College',
        entityId: college.id,
        previousValue: { status: 'SUSPENDED' },
        newValue: { status: 'ACTIVE' },
      }),
    )
    return { ok: true, message: `${college.name} is active again.` }
  } catch (error) {
    console.error('College reactivation failed:', error)
    return { ok: false, message: 'Could not reactivate the college — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Impersonation
// ---------------------------------------------------------------------------

export async function startImpersonation(formData: FormData): Promise<PlatformResult> {
  const ctx = await requireSuperAdmin()
  try {
    // Starting a support session as another user is the most sensitive
    // action on this console: the super-admin must have 2FA on, not
    // just the role. (Pages already redirect staff without 2FA to
    // setup, but an action call does not re-render the layout.)
    if (requiresTwoFactor(ctx)) {
      return {
        ok: false,
        message: 'Set up two-factor authentication before starting a support session.',
      }
    }
    const input = startImpersonationSchema.safeParse({
      collegeId: formData.get('collegeId'),
      targetUserId: formData.get('targetUserId'),
      reason: formData.get('reason'),
      durationMinutes: formData.get('durationMinutes'),
    })
    if (!input.success) {
      return {
        ok: false,
        message: 'Pick a user, write a reason (at least 10 characters), and try again.',
      }
    }
    const data = input.data
    const now = new Date()
    // One active impersonation per super-admin. A new one does NOT end
    // the old one silently — the refusal names it (the spec's error
    // state wins over the "a new one ends the old one" line in the
    // behaviour section; see DECISIONS.md).
    const active = await prisma.impersonationSession.findFirst({
      where: { superAdminId: ctx.user.id, endedAt: null, expiresAt: { gt: now } },
      select: {
        expiresAt: true,
        targetUser: { select: { name: true } },
      },
    })
    if (active) {
      return {
        ok: false,
        message: `You already have an active support session with ${active.targetUser.name} (ends ${active.expiresAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}) — end it first.`,
      }
    }
    const college = await prisma.college.findUnique({
      where: { id: data.collegeId },
      select: { id: true, name: true, status: true },
    })
    if (!college) return { ok: false, message: 'That college no longer exists.' }
    if (college.status === 'SUSPENDED') {
      return { ok: false, message: 'That college is suspended — support sessions are closed.' }
    }
    const target = await prisma.user.findUnique({
      where: { id: data.targetUserId },
      select: { id: true, name: true, email: true, collegeId: true, isActive: true },
    })
    if (!target || target.collegeId !== data.collegeId) {
      return { ok: false, message: 'That user does not belong to this college.' }
    }
    if (!target.isActive) {
      return { ok: false, message: 'That account is deactivated.' }
    }
    const superAdminToken = await getCurrentSessionToken()
    if (!superAdminToken) {
      return { ok: false, message: 'Your session could not be found — sign in again.' }
    }
    const row = await createImpersonationSession({
      superAdminId: ctx.user.id,
      superAdminSessionToken: superAdminToken,
      targetUserId: target.id,
      collegeId: college.id,
      reason: data.reason,
      durationMinutes: data.durationMinutes,
    })
    await bestEffort('IMPERSONATION_STARTED audit', () =>
      writeAudit({
        collegeId: college.id,
        actorId: ctx.user.id,
        action: 'IMPERSONATION_STARTED',
        entityType: 'ImpersonationSession',
        entityId: row.id,
        newValue: {
          superAdminId: ctx.user.id,
          targetUserId: target.id,
          reason: data.reason,
          expiresAt: row.expiresAt.toISOString(),
          durationMinutes: data.durationMinutes,
        },
      }),
    )
    // The college admin is told a support session started (SYSTEM
    // notification + the always-visible list in Support access).
    await bestEffort('Impersonation start notification', () =>
      notifyCollegeAdmins({
        collegeId: college.id,
        title: 'Support session started',
        body: `${ctx.user.name} started a ${data.durationMinutes}-minute support session as ${target.name} (${target.email}). Reason: ${data.reason}`,
        type: 'SYSTEM',
        relatedId: row.id,
      }),
    )
    return {
      ok: true,
      message: `Support session started — you are now signed in as ${target.name}. It ends in ${data.durationMinutes} minutes.`,
      redirectTo: '/dashboard',
    }
  } catch (error) {
    console.error('Impersonation start failed:', error)
    return { ok: false, message: 'Could not start the support session — try again.' }
  }
}

/** End the impersonation behind the current browser (the banner's End
 * button). The caller IS the impersonated session, so the target user
 * is the ctx identity — the session row is found by the Better Auth
 * session id, never by trusting a posted id. On success the
 * super-admin's own session is restored; when the restore cookie is
 * gone, the browser goes to /login instead. */
export async function endImpersonationFromBanner(): Promise<PlatformResult> {
  try {
    const sessionId = await getCurrentSessionId()
    if (!sessionId) {
      return {
        ok: false,
        message: 'Your support session has ended — sign in again.',
        redirectTo: '/login',
      }
    }
    const active = await getActiveImpersonationForSession(sessionId)
    if (!active) {
      return {
        ok: false,
        message: 'No active support session — sign in again.',
        redirectTo: '/login',
      }
    }
    const { superAdminId } = await endImpersonationSession(
      active.id,
      'super-admin',
      active.superAdminId,
    )
    const restored = superAdminId ? await restoreSuperAdminSession(superAdminId) : null
    return {
      ok: true,
      message: 'Support session ended.',
      redirectTo: restored ? '/platform' : '/login',
    }
  } catch (error) {
    console.error('Impersonation end failed:', error)
    return { ok: false, message: 'Could not end the support session — try again.' }
  }
}

/** End one impersonation from the tenant detail page (super-admin,
 * not currently impersonating — e.g. they lost the browser cookie).
 * Any super-admin may end it; the audit records who. */
export async function endImpersonationFromTenant(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const parsed = impersonationIdSchema.safeParse({
      impersonationId: formData.get('impersonationId'),
    })
    if (!parsed.success) {
      return { ok: false, message: 'That support session no longer exists.' }
    }
    const id = parsed.data.impersonationId
    const { ended } = await endImpersonationSession(id, 'super-admin', ctx.user.id)
    if (!ended) {
      return { ok: false, message: 'That support session already ended.' }
    }
    return { ok: true, message: 'Support session ended.' }
  } catch (error) {
    console.error('Impersonation end failed:', error)
    return { ok: false, message: 'Could not end the support session — try again.' }
  }
}

/** The target user's own way out: end the support session aimed at
 * them, from their own settings. Their own session is untouched — the
 * impersonation runs in the super-admin's browser, not theirs. */
export async function endMySupportSession(): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
    const active = await getActiveImpersonationForTarget(ctx.user.id)
    if (!active) {
      return { ok: false, message: 'No support session is active for you.' }
    }
    const { ended } = await endImpersonationSession(active.id, 'target-user', ctx.user.id)
    if (!ended) {
      return { ok: false, message: 'That support session already ended.' }
    }
    return { ok: true, message: 'Support session ended.' }
  } catch (error) {
    console.error('Ending the support session failed:', error)
    return { ok: false, message: 'Could not end the support session — try again.' }
  }
}

/** The active impersonation targeting the signed-in user, if any —
 * for the settings page ("End support session" row). Null when there
 * is none, or when the caller is not signed in. */
export async function getMyActiveImpersonation(): Promise<{
  id: string
  reason: string
  startedAt: string
  expiresAt: string
  superAdminName: string
  collegeName: string
} | null> {
  const ctx = await loadSession()
  if (!ctx) return null
  const active = await getActiveImpersonationForTarget(ctx.user.id)
  if (!active) return null
  return {
    id: active.id,
    reason: active.reason,
    startedAt: active.startedAt.toISOString(),
    expiresAt: active.expiresAt.toISOString(),
    superAdminName: active.superAdmin.name,
    collegeName: active.college.name,
  }
}

// ---------------------------------------------------------------------------
// Email domain verification (Phase 5, E3)
// ---------------------------------------------------------------------------

const emailDomainSchema = z.object({
  collegeId: z.string().min(1),
  verified: z.preprocess((v) => v === 'true' || v === true, z.boolean()),
})

/** Mark a college's email-from domain verified (or revoke it).
 * Platform-only by design: the college admin sets the address in
 * branding settings, but only the platform flips this after the
 * domain's SPF/DKIM records verify in Resend — otherwise any tenant
 * could spoof any sender domain. Audited. */
export async function setEmailDomainVerified(formData: FormData): Promise<ActionResult> {
  const ctx = await requireSuperAdmin()
  try {
    const input = emailDomainSchema.safeParse({
      collegeId: formData.get('collegeId'),
      verified: formData.get('verified'),
    })
    if (!input.success) return { ok: false, message: 'Check the college and try again.' }
    const college = await prisma.college.findUnique({
      where: { id: input.data.collegeId },
      select: { settings: true },
    })
    if (!college) return { ok: false, message: 'College not found.' }
    const branding = parseCollegeSettings(college.settings).branding
    if (input.data.verified && !branding.emailFrom) {
      return {
        ok: false,
        message: 'This college has not set an email-from address yet.',
      }
    }
    const raw = (college.settings as Record<string, unknown> | null) ?? {}
    const rawBranding =
      raw.branding && typeof raw.branding === 'object' && !Array.isArray(raw.branding)
        ? (raw.branding as Record<string, unknown>)
        : {}
    await prisma.college.update({
      where: { id: input.data.collegeId },
      data: {
        settings: {
          ...raw,
          branding: { ...rawBranding, emailDomainVerified: input.data.verified },
        } as Prisma.InputJsonValue,
      },
    })
    await bestEffort('EMAIL_DOMAIN_VERIFIED audit', () =>
      writeAudit({
        collegeId: input.data.collegeId,
        actorId: ctx.user.id,
        action: 'EMAIL_DOMAIN_VERIFIED',
        entityType: 'College',
        entityId: input.data.collegeId,
        previousValue: { emailDomainVerified: branding.emailDomainVerified },
        newValue: { emailDomainVerified: input.data.verified, emailFrom: branding.emailFrom },
      }),
    )
    return {
      ok: true,
      message: input.data.verified
        ? 'Email domain marked verified — tenant sender is live.'
        : 'Email domain verification revoked — platform sender applies.',
    }
  } catch (error) {
    console.error('Email domain verification failed:', error)
    return { ok: false, message: 'Could not update email verification — try again.' }
  }
}
