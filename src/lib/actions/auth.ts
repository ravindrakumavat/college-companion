'use server'

import bcrypt from 'bcryptjs'
import { headers } from 'next/headers'
import { z } from 'zod'

import { BCRYPT_COST, auth } from '@/lib/auth'
import { writeAudit } from '@/lib/auth-lockout'
import { createInvitedUser, sendInviteEmail } from '@/lib/invite'
import { prisma } from '@/lib/prisma'
import { bestEffort } from '@/lib/action-result'
import { requireAuth, requireCollegeAdmin, impersonationMarker } from '@/lib/auth-server'
import { checkStudentLimit } from '@/lib/platform-data'
import { getCalendarFeedUrl, rotateCalendarFeed } from '@/lib/calendar-feed'
import { getStudentScope } from '@/lib/student-data'
import {
  notificationPrefsSchema,
  parseNotificationPrefs,
  type NotificationPrefs,
} from '@/lib/notification-prefs'

import type { ActionResult } from '@/lib/action-result'

// Auth Server Actions (Phase 1). Every action re-verifies the session and
// the caller's role against the database — the client is never trusted.

// ---------------------------------------------------------------------------
// Invite (college admin only). Creates the account and emails an activation
// link; the invitee sets their password on first activation (/activate).
// There is NO open registration: /register only explains this flow.
// ---------------------------------------------------------------------------

const inviteSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.email().trim().toLowerCase(),
  role: z.enum(['STUDENT', 'FACULTY', 'HOD', 'COLLEGE_ADMIN']),
})

type InviteInput = z.infer<typeof inviteSchema>

function parseInviteForm(formData: FormData): InviteInput | null {
  const parsed = inviteSchema.safeParse({
    name: formData.get('name'),
    email: formData.get('email'),
    role: formData.get('role'),
  })
  return parsed.success ? parsed.data : null
}

async function checkCollegeEmailDomain(collegeId: string, email: string): Promise<string | null> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { domain: true },
  })
  if (college?.domain && !email.endsWith(`@${college.domain}`)) {
    return `The email must be a ${college.domain} college email.`
  }
  return null
}

async function checkNoExistingUser(
  collegeId: string,
  email: string,
): Promise<
  | { exists: false; pendingActivation: false; id: null }
  | { exists: true; pendingActivation: boolean; id: string }
> {
  const existing = await prisma.user.findUnique({
    where: { collegeId_email: { collegeId, email } },
    select: { id: true, mustSetPassword: true },
  })
  if (!existing) return { exists: false, pendingActivation: false, id: null }
  return { exists: true, pendingActivation: existing.mustSetPassword, id: existing.id }
}

export async function inviteUser(formData: FormData): Promise<ActionResult> {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return { ok: false, message: 'Your account belongs to no college.' }
  }
  // An impersonation session cannot grant roles (S1): inviting creates
  // a user with a role, and support must never mint accounts.
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot invite users during a support session.' }
  }
  try {
    const input = parseInviteForm(formData)
    if (!input) {
      return { ok: false, message: 'Check the name, email and role and try again.' }
    }
    const domainError = await checkCollegeEmailDomain(ctx.collegeId, input.email)
    if (domainError) return { ok: false, message: domainError }
    const existing = await checkNoExistingUser(ctx.collegeId, input.email)
    if (existing.exists && !existing.pendingActivation) {
      return { ok: false, message: 'An account with this email already exists at your college.' }
    }
    if (existing.exists && existing.pendingActivation) {
      // The account was created (invite or CSV import) but never
      // activated — re-send the activation email instead of failing.
      // The user row already exists, so nothing is created here.
      // Sending throws when email is not configured (no RESEND_API_KEY
      // in production) — catch it and say so instead of crashing.
      try {
        await sendInviteEmail(input.email)
      } catch {
        return {
          ok: false,
          message: `Could not send the activation email to ${input.email} — try again.`,
        }
      }
      // The audit must not fail an invite that already went out: if
      // it throws, log it and still report the re-send as sent.
      try {
        await writeAudit({
          collegeId: ctx.collegeId,
          actorId: ctx.user.id,
          impersonation: impersonationMarker(ctx),
          action: 'USER_INVITED',
          entityType: 'User',
          entityId: existing.id,
          newValue: { email: input.email, role: input.role, resent: true },
        })
      } catch (error) {
        console.error('Failed to write USER_INVITED audit entry', error)
      }
      return { ok: true, message: `Invitation re-sent to ${input.email}.` }
    }
    // Student limit (S1): inviting a student past the plan's limit is
    // refused. Re-sends above do not create a student, so they are not
    // limited.
    if (input.role === 'STUDENT') {
      const limitError = await checkStudentLimit(ctx.collegeId, 1)
      if (limitError) return { ok: false, message: limitError }
    }
    const user = await createInvitedUser(ctx.collegeId, input)
    // Same throw as the re-send branch: the account is created, but the
    // invite has not gone out until the email succeeds, so the audit
    // entry (USER_INVITED) is written only after the send.
    try {
      await sendInviteEmail(input.email)
    } catch {
      return {
        ok: true,
        message: `Account created for ${input.email}, but the activation email could not be sent — re-send the invite from the Invite page.`,
      }
    }
    // The audit must not fail an invite that already went out: if
    // it throws, log it and still report the send as sent.
    try {
      await writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'USER_INVITED',
        entityType: 'User',
        entityId: user.id,
        newValue: { email: input.email, role: input.role },
      })
    } catch (error) {
      console.error('Failed to write USER_INVITED audit entry', error)
    }
    return { ok: true, message: `Invitation sent to ${input.email}.` }
  } catch (error) {
    console.error('Invitation failed:', error)
    return { ok: false, message: 'Could not create the invitation — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Activation: set the first password after an invite. Only works while
// mustSetPassword is set — a signed-in user can never use it to overwrite
// a password without knowing the current one (that is changePassword).
// ---------------------------------------------------------------------------

const setPasswordSchema = z
  .object({
    password: z.string().min(8, 'Use at least 8 characters.').max(128),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: 'Passwords do not match.',
    path: ['confirm'],
  })

export async function setInitialPassword(formData: FormData): Promise<ActionResult> {
  const ctx = await requireAuth()
  // An impersonation session cannot set the target's password (S1) —
  // that would let a support session lock the real user out of their
  // own account. Same rule as the change-password endpoint block.
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot set a password during a support session.' }
  }
  const parsed = setPasswordSchema.safeParse({
    password: formData.get('password'),
    confirm: formData.get('confirm'),
  })
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid password.' }
  }
  try {
    const user = await prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { mustSetPassword: true, collegeId: true },
    })
    if (!user?.mustSetPassword) {
      return {
        ok: false,
        message: 'Your password is already set. Use Change password in Settings.',
      }
    }
    const hash = await bcrypt.hash(parsed.data.password, BCRYPT_COST)
    const account = await prisma.account.findFirst({
      where: { providerId: 'credential', userId: ctx.user.id },
      select: { id: true },
    })
    if (!account) {
      return { ok: false, message: 'No credential account found. Contact your college admin.' }
    }
    await prisma.account.update({ where: { id: account.id }, data: { password: hash } })
    await prisma.user.update({
      where: { id: ctx.user.id },
      data: { passwordHash: hash, mustSetPassword: false },
    })
    await bestEffort('Password-set audit', () =>
      writeAudit({
        collegeId: user.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'PASSWORD_SET',
        entityType: 'User',
        entityId: ctx.user.id,
      }),
    )
    return { ok: true, message: 'Password set — welcome to Companion.' }
  } catch (error) {
    console.error('Setting initial password failed:', error)
    return { ok: false, message: 'Could not set the password — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Security status for Settings (is 2FA on for this user?).
// ---------------------------------------------------------------------------

export async function getSecurityStatus(): Promise<{ twoFactorEnabled: boolean }> {
  const ctx = await requireAuth()
  return { twoFactorEnabled: ctx.user.twoFactorEnabled }
}

// ---------------------------------------------------------------------------
// Sign out everywhere (Settings). Revokes ALL sessions for the user —
// including the current one — then the client redirects to /login.
// Separate from password change, which only revokes other sessions.
//
// NOTE: revoking deletes the database rows only. It does NOT clear the
// session cookie in the caller's browser, so the caller MUST also run
// authClient.signOut() (which deletes the cookie) before navigating to
// /login — otherwise the proxy sees the stale cookie, redirects /login
// to /dashboard, the layout rejects the dead session and redirects back
// to /login, and the user is stuck in that loop on a blank page.
// ---------------------------------------------------------------------------

export async function revokeAllSessions(): Promise<ActionResult> {
  const ctx = await requireAuth()
  // An impersonation session cannot revoke the target's sessions (S1):
  // it would sign the real user out everywhere and kill the support
  // session itself. The target ends a support session from Settings
  // instead; their own sign-out-everywhere still works.
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot sign out everywhere during a support session.' }
  }
  try {
    await auth.api.revokeSessions({ headers: await headers() })
    await bestEffort('Session revocation audit', () =>
      writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'SESSIONS_REVOKED',
        entityType: 'User',
        entityId: ctx.user.id,
      }),
    )
    return { ok: true, message: 'Signed out on all devices.' }
  } catch (error) {
    console.error('Revoking sessions failed:', error)
    return { ok: false, message: 'Could not sign out everywhere — try again.' }
  }
}

// ---------------------------------------------------------------------------
// Notification preferences (Settings). Persisted on User.notificationPrefs.
// ---------------------------------------------------------------------------

// Shape + defaults live in lib/notification-prefs.ts (C2): push master
// switch, dailySummary = digest opt-in, per-event email toggles
// (default on). Stored merged so the calendar feed nonce survives.

export async function getNotificationPrefs(): Promise<NotificationPrefs> {
  const ctx = await requireAuth()
  const user = await prisma.user.findUnique({
    where: { id: ctx.user.id },
    select: { notificationPrefs: true },
  })
  return parseNotificationPrefs(user?.notificationPrefs)
}

export async function updateNotificationPrefs(prefs: NotificationPrefs): Promise<ActionResult> {
  const ctx = await requireAuth()
  const parsed = notificationPrefsSchema.safeParse(prefs)
  if (!parsed.success) return { ok: false, message: 'Those preferences look invalid.' }
  try {
    // Merge into the stored JSON — notificationPrefs also carries the
    // calendar feed nonce (C4); overwriting the whole object would
    // silently rotate the feed URL.
    const user = await prisma.user.findUnique({
      where: { id: ctx.user.id },
      select: { notificationPrefs: true },
    })
    const existing =
      user?.notificationPrefs && typeof user.notificationPrefs === 'object'
        ? (user.notificationPrefs as Record<string, unknown>)
        : {}
    await prisma.user.update({
      where: { id: ctx.user.id },
      data: { notificationPrefs: { ...existing, ...parsed.data } },
    })
  } catch (error) {
    console.error('Saving notification preferences failed:', error)
    return { ok: false, message: 'Could not save that preference. Try again.' }
  }
  return { ok: true, message: 'Preferences saved.' }
}

// ---------------------------------------------------------------------------
// Calendar subscribe feed (Settings, Phase 3 C4). Students only — the
// feed is the student's own timetable. The URL carries an HMAC token;
// regenerating rotates the per-user nonce and kills every old URL.
// ---------------------------------------------------------------------------

export async function getMyCalendarFeedUrl(): Promise<string | null> {
  const ctx = await requireAuth()
  const scope = await getStudentScope(ctx)
  if (!scope) return null
  return getCalendarFeedUrl(ctx.user.id)
}

export async function regenerateCalendarFeed(): Promise<ActionResult & { url?: string }> {
  const ctx = await requireAuth()
  // A support session must not rotate the target's feed credential —
  // same rule as password/2FA changes (S1).
  if (ctx.impersonation) {
    return { ok: false, message: 'Cannot regenerate the calendar link during a support session.' }
  }
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return { ok: false, message: 'The calendar feed is for students with an active enrolment.' }
  }
  try {
    const url = await rotateCalendarFeed(ctx.user.id)
    await bestEffort('Calendar feed rotation audit', () =>
      writeAudit({
        collegeId: ctx.collegeId,
        actorId: ctx.user.id,
        impersonation: impersonationMarker(ctx),
        action: 'CALENDAR_FEED_TOKEN_ROTATED',
        entityType: 'User',
        entityId: ctx.user.id,
      }),
    )
    return { ok: true, message: 'New calendar link created — the old one no longer works.', url }
  } catch (error) {
    console.error('Regenerating calendar feed failed:', error)
    return { ok: false, message: 'Could not regenerate the calendar link. Try again.' }
  }
}

// ---------------------------------------------------------------------------
// Account deletion request (Settings). Governed, never instant: the request
// is recorded in the append-only AuditLog and notified to the college
// admins, who action it. Academic records held by the college are never
// deleted by this flow.
// ---------------------------------------------------------------------------

export async function requestAccountDeletion(): Promise<ActionResult> {
  const ctx = await requireAuth()
  try {
    await writeAudit({
      collegeId: ctx.collegeId,
      actorId: ctx.user.id,
      impersonation: impersonationMarker(ctx),
      action: 'ACCOUNT_DELETION_REQUESTED',
      entityType: 'User',
      entityId: ctx.user.id,
      newValue: { requestedAt: new Date().toISOString() },
    })
    if (ctx.collegeId) {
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
              body: `${ctx.user.name} (${ctx.user.email}) asked for their account to be deleted. Review it before acting — academic records held by the college are not affected.`,
              type: 'SYSTEM' as const,
            })),
          })
        }
      })
    }
    return {
      ok: true,
      message:
        'Request recorded. A college admin will review it and contact you — nothing is deleted yet.',
    }
  } catch (error) {
    console.error('Account deletion request failed:', error)
    return { ok: false, message: 'Could not send the request — try again.' }
  }
}
