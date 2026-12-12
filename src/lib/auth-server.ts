import 'server-only'

import { cache } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { auth } from './auth'
import { prisma } from './prisma'
import {
  SESSION_EXPIRED_PARAM,
  SESSION_EXPIRED_VALUE,
  SUSPENDED_PARAM,
  SUSPENDED_VALUE,
} from './session-flag'
import { endImpersonationSession } from './impersonation'
import { hasAnyRole, isSuperAdminSession, requiresTwoFactorFor } from './permissions'
import type { Role } from '@prisma/client'

// Data Access Layer (Phase 1). ONE shared helper every API route and
// Server Action must use — never trust the frontend, never read the
// session cookie directly, never bake roles into a token.
//
// Roles come fresh from the database on every request (UserRole rows),
// so a role change takes effect immediately.

// An active impersonation session, resolved by loadSession when the
// current Better Auth session is the one created for the target user.
// The session identity itself is the TARGET user's (their college,
// their roles) — this object only carries the support-session facts
// the shell banner and the audit marker need.
export type ImpersonationContext = {
  id: string
  superAdminId: string
  superAdminName: string
  reason: string
  expiresAt: Date
}

export type AuthContext = {
  user: {
    id: string
    email: string
    name: string
    collegeId: string | null
    emailVerified: boolean
    twoFactorEnabled: boolean
    mustSetPassword: boolean
  }
  collegeId: string | null
  roles: Role[]
  /** Present only while the session is an impersonation session. */
  impersonation?: ImpersonationContext
}

export const loadSession = cache(async (): Promise<AuthContext | null> => {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return null
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      email: true,
      name: true,
      collegeId: true,
      emailVerified: true,
      twoFactorEnabled: true,
      mustSetPassword: true,
      isActive: true,
      roles: { select: { role: true } },
      college: { select: { status: true } },
    },
  })
  if (!user || !user.isActive) return null
  // A suspended college is read-only, never deleted — but its users
  // cannot use the app at all: existing sessions are rejected here
  // (S1). Sign-in is rejected separately, in better-auth's before hook
  // (src/lib/auth.ts), with the suspended message.
  if (user.college?.status === 'SUSPENDED') return null
  const base: AuthContext = {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      collegeId: user.collegeId,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      mustSetPassword: user.mustSetPassword,
    },
    collegeId: user.collegeId,
    roles: user.roles.map((r) => r.role),
  }
  // Impersonation detection (S1): the current Better Auth session is
  // an impersonation session exactly when an ImpersonationSession row
  // links to it by sessionId. The link — not the target user id — is
  // what matters: looking the row up by targetUserId would wrongly
  // treat the target's own concurrent sessions as impersonated. One
  // extra indexed lookup per request; the row is @unique on sessionId.
  const imp = await prisma.impersonationSession.findUnique({
    where: { sessionId: session.session.id },
    select: {
      id: true,
      superAdminId: true,
      reason: true,
      expiresAt: true,
      endedAt: true,
      superAdmin: { select: { name: true } },
    },
  })
  if (!imp) return base
  if (imp.endedAt || imp.expiresAt <= new Date()) {
    // Expiry ends it automatically: the session is rejected, and the
    // end is recorded best-effort so the audit log shows it (ended by
    // expiry). Fire-and-forget — it must never block the redirect.
    void endImpersonationSession(imp.id, 'expiry', null).catch(() => undefined)
    return null
  }
  return {
    ...base,
    impersonation: {
      id: imp.id,
      superAdminId: imp.superAdminId,
      superAdminName: imp.superAdmin.name,
      reason: imp.reason,
      expiresAt: imp.expiresAt,
    },
  }
})

/** When loadSession returns null but the browser still holds a live
 * Better Auth session for a user of a suspended college, the login
 * redirect carries ?suspended=1 so the login page can say so plainly.
 * Only runs on the already-failing path (no usable session), so the
 * extra lookups cost nothing for signed-in users. */
async function suspendedCollegeId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null)
  if (!session?.user) return null
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { collegeId: true },
  })
  if (!user?.collegeId) return null
  const college = await prisma.college.findUnique({
    where: { id: user.collegeId },
    select: { status: true },
  })
  return college?.status === 'SUSPENDED' ? user.collegeId : null
}

/** Require a session; redirect to /login when there is none. */
export async function requireAuth(next?: string): Promise<AuthContext> {
  const ctx = await loadSession()
  if (!ctx) {
    // The guard runs after the proxy has already passed the request
    // through — on a protected page that usually means a session cookie is
    // present, so reaching here means no database session where one was
    // expected: the session is gone (expired, or revoked elsewhere via
    // password change or sign-out everywhere on another device). Flag it
    // so the proxy lets the browser reach the sign-in form instead of
    // bouncing it back to /dashboard forever (see src/proxy.ts). The flag
    // carries no trust: /login still requires credentials. (The guard is
    // also reached from /activate and Server Actions, where no cookie need
    // be present — the flag simply marks "no session where one was
    // expected" there too.)
    const params = new URLSearchParams()
    if (next) params.set('next', next)
    // A suspended college gets its own flag instead of the expired one
    // (S1) — the login page then names the suspension plainly.
    if (await suspendedCollegeId()) {
      params.set(SUSPENDED_PARAM, SUSPENDED_VALUE)
    } else {
      params.set(SESSION_EXPIRED_PARAM, SESSION_EXPIRED_VALUE)
    }
    redirect(`/login?${params.toString()}`)
  }
  return ctx
}

export { STAFF_ROLES } from './permissions'

/** True when this user must have 2FA enabled but does not. */
export function requiresTwoFactor(ctx: AuthContext): boolean {
  return requiresTwoFactorFor(ctx.roles, ctx.user.twoFactorEnabled)
}

/** Redirect staff/admin without 2FA to the setup page. Server-side —
// the client-side gate is only a fallback. Settings itself is exempt:
// that is where setup happens. A null pathname (header missing) does
// NOT redirect — it would loop on /settings — and the client gate
// covers that case instead. */
export function enforceTwoFactor(ctx: AuthContext, pathname: string | null): void {
  if (pathname === null) return
  if (requiresTwoFactor(ctx) && pathname !== '/settings') {
    redirect('/settings?setup2fa=1')
  }
}

/** Require one of the given roles (checked against the DB, not the token). */
export async function requireRole(roles: Role[], next?: string): Promise<AuthContext> {
  const ctx = await requireAuth(next)
  if (!hasAnyRole(ctx.roles, roles)) {
    throw new Error(`Forbidden: requires one of ${roles.join(', ')}`)
  }
  return ctx
}

/** Require a real platform super-admin session (S1): the SUPER_ADMIN
 * role AND no college. An impersonated session can never satisfy this
 * — the target user is a college user — but the check is explicit, so
 * the /platform guard does not silently depend on that. Server
 * Actions use this (a throw becomes the client's generic error toast);
 * pages use requireAuth + a manual role check so they can render the
 * polite PlatformOnlyNotice instead of the error boundary. */
export async function requireSuperAdmin(next?: string): Promise<AuthContext> {
  const ctx = await requireRole(['SUPER_ADMIN'], next)
  if (
    !isSuperAdminSession({
      roles: ctx.roles,
      collegeId: ctx.collegeId,
      impersonating: Boolean(ctx.impersonation),
    })
  ) {
    throw new Error('Forbidden: requires a platform super-admin session')
  }
  return ctx
}

/** The audit marker every action taken during an impersonation session
 * must carry (S1): the target user stays the actor, and the entry's
 * newValue names the impersonating super-admin and the impersonation
 * session, so the college can tell support actions from the user's own
 * actions. Call sites pass `impersonation: impersonationMarker(ctx)`
 * to writeAudit; without an impersonation it is undefined and
 * writeAudit writes the entry unchanged. */
export function impersonationMarker(
  ctx: AuthContext,
): { impersonatedBy: string; impersonationId: string } | undefined {
  if (!ctx.impersonation) return undefined
  return {
    impersonatedBy: ctx.impersonation.superAdminId,
    impersonationId: ctx.impersonation.id,
  }
}

/** Require the COLLEGE_ADMIN role AND a college. Returns null when the
 * admin account belongs to no college instead of throwing, so
 * data-returning callers (getImportJobs) can answer with an empty list
 * rather than crash the page. */
export type CollegeAdminContext = AuthContext & { collegeId: string }

export async function requireCollegeAdmin(): Promise<CollegeAdminContext | null> {
  const ctx = await requireRole(['COLLEGE_ADMIN'])
  if (!ctx.collegeId) return null
  return { ...ctx, collegeId: ctx.collegeId }
}

/** True when the signed-in user may act on this student's records.
 * Students may act on their own record; staff and admins only on
 * students of their own college (Phase 2 refines this to assigned
 * classes / departments). The college match itself is enforced by the
 * query in getStudentForViewer — this predicate only gates on the
 * caller having a college at all. Not exported: its only caller is
 * getStudentForViewer in this file, so no other code should rely on
 * it alone. */
function canAccessStudent(ctx: AuthContext, studentId: string): boolean {
  if (ctx.user.id === studentId) return true
  if (ctx.roles.some((r) => r !== 'STUDENT') && ctx.collegeId !== null) return true
  return false
}

/** Load a student record, scoped to the caller's college and enrolment.
 * A college-less viewer (the platform super-admin) reads NO student
 * records: the permissions matrix allows super-admin access only
 * through logged, time-boxed impersonation for support (Phase 2, S1)
 * — and an impersonated session carries the target's collegeId, so it
 * passes this filter as the target, never as a college-less viewer.
 * The college filter is unconditional here, never dropped when
 * collegeId is null. */
export async function getStudentForViewer(ctx: AuthContext, studentId: string) {
  if (!canAccessStudent(ctx, studentId)) return null
  if (!ctx.collegeId) return null
  return prisma.user.findFirst({
    where: {
      id: studentId,
      collegeId: ctx.collegeId,
      roles: { some: { role: 'STUDENT' } },
    },
    select: {
      id: true,
      email: true,
      name: true,
      collegeId: true,
      rollNumber: true,
      departmentId: true,
    },
  })
}
