import 'server-only'

import { cache } from 'react'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'

import { auth } from './auth'
import { prisma } from './prisma'
import { SESSION_EXPIRED_PARAM, SESSION_EXPIRED_VALUE } from './session-flag'
import type { Role } from '@prisma/client'

// Data Access Layer (Phase 1). ONE shared helper every API route and
// Server Action must use — never trust the frontend, never read the
// session cookie directly, never bake roles into a token.
//
// Roles come fresh from the database on every request (UserRole rows),
// so a role change takes effect immediately.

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
    },
  })
  if (!user || !user.isActive) return null
  return {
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
})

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
    params.set(SESSION_EXPIRED_PARAM, SESSION_EXPIRED_VALUE)
    redirect(`/login?${params.toString()}`)
  }
  return ctx
}

// Every role except STUDENT must have TOTP two-factor enabled.
export const STAFF_ROLES: Role[] = ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN']

/** True when this user must have 2FA enabled but does not. */
export function requiresTwoFactor(ctx: AuthContext): boolean {
  return ctx.roles.some((r) => STAFF_ROLES.includes(r)) && !ctx.user.twoFactorEnabled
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
  if (!roles.some((r) => ctx.roles.includes(r))) {
    throw new Error(`Forbidden: requires one of ${roles.join(', ')}`)
  }
  return ctx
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
 * through logged, time-boxed impersonation for support, which Phase 1
 * has no mechanism for — so the college filter is unconditional here,
 * never dropped when collegeId is null. */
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
