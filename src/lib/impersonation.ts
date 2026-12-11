import 'server-only'

import { cookies, headers } from 'next/headers'
import { timingSafeEqual } from 'node:crypto'
import { makeSignature } from 'better-auth/crypto'

import { auth } from './auth'
import { prisma } from './prisma'
import { writeAudit } from './auth-lockout'
import type { ImpersonationSession } from '@prisma/client'

// Impersonation mechanics (Phase 2, S1). The session swap, done
// deliberately with better-auth's own primitives instead of the admin
// plugin's impersonateUser — which we do NOT register: it would need
// an `impersonatedBy` column on the sessions table (a schema change
// Phase 2 forbids) and it exposes a whole admin API surface (ban,
// setRole, removeUser, ...) this product does not want.
//
// How the swap works (mirrors the plugin's design, see
// node_modules/better-auth/dist/plugins/admin/routes.mjs):
// 1. Start: create a Better Auth session row for the TARGET user via
//    the internal adapter (expires with the impersonation, never the
//    7-day default), create the ImpersonationSession row linking to
//    it by sessionId, swap the browser's session cookie to the new
//    token, and keep the super-admin's token in a signed httpOnly
//    cookie so ending restores it.
// 2. While active: loadSession (auth-server.ts) resolves the swapped
//    cookie to the target user's AuthContext — every college-scoped
//    query, permission check and audit rule then applies exactly as
//    if that user had signed in. The ImpersonationSession row is found
//    by sessionId, never by targetUserId, so the target's own
//    concurrent sessions are never mistaken for impersonation.
// 3. End: the row is marked ended, the Better Auth session row is
//    deleted (the token cannot be replayed), and the super-admin's
//    cookie is restored from the signed cookie — or the browser goes
//    to /login when that cookie is gone.
//
// Cookie values are signed exactly the way better-auth signs its own
// session cookie (`${value}.${base64(hmac-sha256(secret, value))}` —
// see better-call's serializeSignedCookie); getSession verifies the
// signature, so an unsigned or tampered value resolves to no session.

import { IMPERSONATOR_COOKIE } from '@/lib/impersonation-constants'

export type ImpersonationEndedBy = 'super-admin' | 'target-user' | 'expiry'

/** Sign a cookie value the way better-auth signs its session cookie. */
async function signCookieValue(value: string): Promise<string> {
  const ctx = await auth.$context
  const signature = await makeSignature(value, ctx.secret)
  return `${value}.${signature}`
}

/** Verify a signed cookie value; the raw value, or null when the
 * signature does not match (tampered or forged). Compared in constant
 * time so the check does not leak how much of the signature matched.
 * Exported for the auth hook (src/lib/auth.ts), which resolves the
 * impersonation behind a request without a getSession dispatch. */
export async function verifySignedCookieValue(signed: string): Promise<string | null> {
  const pos = signed.lastIndexOf('.')
  if (pos < 1) return null
  const value = signed.slice(0, pos)
  const signature = signed.slice(pos + 1)
  const ctx = await auth.$context
  const expected = await makeSignature(value, ctx.secret)
  const a = Buffer.from(signature)
  const b = Buffer.from(expected)
  if (a.length !== b.length) return null
  return timingSafeEqual(a, b) ? value : null
}

/** The impersonator cookie's name. It carries the `__Secure-`
 * prefix exactly when better-auth's own session cookie does
 * (production/https) — a `__Secure-` cookie without the Secure
 * attribute is rejected by browsers, so the prefix tracks the
 * session cookie instead of the environment. Both the set site and
 * the read sites below derive it from the same source, so they
 * always agree within a deployment. */
async function impersonatorCookieName(): Promise<string> {
  const ctx = await auth.$context
  return ctx.authCookies.sessionToken.name.startsWith('__Secure-')
    ? `__Secure-${IMPERSONATOR_COOKIE}`
    : IMPERSONATOR_COOKIE
}

/** Serialize one Set-Cookie header line from the session cookie's
 * own attributes (camelCase, as better-auth builds them), so a
 * restore issued as response headers carries exactly the flags the
 * cookie was set with. */
function serializeCookie(
  name: string,
  value: string,
  attrs: {
    path?: string
    httpOnly?: boolean
    secure?: boolean
    sameSite?: string
    maxAge?: number
    domain?: string
  },
): string {
  const parts = [`${name}=${value}`]
  if (attrs.maxAge !== undefined) parts.push(`Max-Age=${attrs.maxAge}`)
  if (attrs.domain) parts.push(`Domain=${attrs.domain}`)
  if (attrs.path) parts.push(`Path=${attrs.path}`)
  if (attrs.httpOnly) parts.push('HttpOnly')
  if (attrs.secure) parts.push('Secure')
  if (attrs.sameSite) {
    const s = attrs.sameSite.toLowerCase()
    parts.push(`SameSite=${s === 'none' ? 'None' : s === 'strict' ? 'Strict' : 'Lax'}`)
  }
  return parts.join('; ')
}

/** The stored super-admin session behind the impersonator cookie, if
 * it is still a live session of the given super-admin. Consumes the
 * cookie either way: the impersonation is over, so it must not
 * linger — including when the stored token is missing, tampered, or
 * expired. Shared by the banner restore (Server Action) and the
 * sign-out restore (auth after hook, as response headers). */
async function resolveStoredSuperAdminSession(
  superAdminId: string,
): Promise<{ token: string; maxAgeSeconds: number } | null> {
  const store = await cookies()
  const cookieName = await impersonatorCookieName()
  const raw = store.get(cookieName)?.value
  store.delete(cookieName)
  if (!raw) return null
  const token = await verifySignedCookieValue(raw)
  if (!token) return null
  const baSession = await prisma.session.findUnique({
    where: { token },
    select: { userId: true, expiresAt: true },
  })
  if (!baSession || baSession.userId !== superAdminId || baSession.expiresAt <= new Date()) {
    return null
  }
  // The super-admin session outlives the impersonation (7 days), so
  // restore its full remaining life, not the impersonation window.
  const maxAgeSeconds = Math.max(
    60,
    Math.floor((baSession.expiresAt.getTime() - Date.now()) / 1000),
  )
  return { token, maxAgeSeconds }
}

/** Better Auth's cookie attributes carry sameSite as 'lax' | 'strict'
 * | 'none' | 'Strict' | 'Lax' | 'None', but Next's cookies().set()
 * only accepts the lowercase forms. Normalise before setting. */
function nextCookieOptions(
  attributes: Awaited<typeof auth.$context>['authCookies']['sessionToken']['attributes'],
  maxAge: number,
) {
  const sameSite = attributes.sameSite
    ? (String(attributes.sameSite).toLowerCase() as 'lax' | 'strict' | 'none')
    : undefined
  return {
    ...attributes,
    sameSite,
    maxAge,
  }
}

/** Set the browser's session cookie to a Better Auth session token,
 * with better-auth's own cookie name and attributes (so the name gets
 * the __Secure- prefix and secure flag in production, and stays plain
 * on http://localhost). maxAge bounds the cookie to the impersonation
 * window — the token itself expires with it. */
async function setSessionCookie(token: string, maxAgeSeconds: number): Promise<void> {
  const ctx = await auth.$context
  const store = await cookies()
  store.set(
    ctx.authCookies.sessionToken.name,
    await signCookieValue(token),
    nextCookieOptions(ctx.authCookies.sessionToken.attributes, maxAgeSeconds),
  )
}

/** The id of the Better Auth session behind the current request, or
 * null when there is none. */
export async function getCurrentSessionId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null)
  return session?.session.id ?? null
}

/** The raw token of the Better Auth session behind the current
 * request, or null. Needed at impersonation start: the super-admin's
 * token is stored (signed) so ending can restore it. */
export async function getCurrentSessionToken(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null)
  return session?.session.token ?? null
}

/** The active impersonation behind one Better Auth session, if any.
 * Ended or expired rows do not count — a stale row must never
 * re-activate a session. */
export async function getActiveImpersonationForSession(sessionId: string) {
  return prisma.impersonationSession.findFirst({
    where: { sessionId, endedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      superAdminId: true,
      targetUserId: true,
      collegeId: true,
      reason: true,
      expiresAt: true,
    },
  })
}

/** The active impersonation targeting one user, if any — for the
 * target user's own settings page ("End support session"). */
export async function getActiveImpersonationForTarget(targetUserId: string) {
  return prisma.impersonationSession.findFirst({
    where: { targetUserId, endedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      reason: true,
      startedAt: true,
      expiresAt: true,
      superAdmin: { select: { id: true, name: true } },
      college: { select: { id: true, name: true } },
    },
    orderBy: { startedAt: 'desc' },
  })
}

/**
 * Start the swap: a Better Auth session for the target user plus the
 * ImpersonationSession row, then the cookie swap. The caller has
 * already verified the super-admin, the target's college, the reason
 * and the duration. If the row write fails, the orphaned Better Auth
 * session is deleted so no token exists without a row behind it.
 */
export async function createImpersonationSession(input: {
  superAdminId: string
  superAdminSessionToken: string
  targetUserId: string
  collegeId: string
  reason: string
  durationMinutes: number
}): Promise<ImpersonationSession> {
  const expiresAt = new Date(Date.now() + input.durationMinutes * 60 * 1000)
  const ctx = await auth.$context
  // overrideAll=true so the expiresAt override wins over the default
  // 7-day expiry (the adapter applies the override last only then).
  const baSession = await ctx.internalAdapter.createSession(
    input.targetUserId,
    false,
    { expiresAt },
    true,
  )
  try {
    const row = await prisma.impersonationSession.create({
      data: {
        collegeId: input.collegeId,
        superAdminId: input.superAdminId,
        targetUserId: input.targetUserId,
        sessionId: baSession.id,
        reason: input.reason,
        expiresAt,
      },
    })
    const maxAgeSeconds = input.durationMinutes * 60
    await setSessionCookie(baSession.token, maxAgeSeconds)
    const store = await cookies()
    store.set(
      await impersonatorCookieName(),
      await signCookieValue(input.superAdminSessionToken),
      nextCookieOptions(ctx.authCookies.sessionToken.attributes, maxAgeSeconds),
    )
    return row
  } catch (error) {
    await prisma.session.delete({ where: { id: baSession.id } }).catch(() => undefined)
    throw error
  }
}

/**
 * End an impersonation session. Idempotent: ending twice is a no-op
 * the second time (already ended). Marks the row, deletes the Better
 * Auth session row so the token cannot be replayed, and writes
 * IMPERSONATION_ENDED naming who ended it. The audit failure is
 * logged, never thrown — the end itself already landed.
 */
export async function endImpersonationSession(
  id: string,
  endedBy: ImpersonationEndedBy,
  revokedById: string | null,
): Promise<{ ended: boolean; superAdminId: string | null }> {
  const row = await prisma.impersonationSession.findUnique({ where: { id } })
  if (!row) return { ended: false, superAdminId: null }
  if (row.endedAt) return { ended: false, superAdminId: row.superAdminId }
  await prisma.$transaction([
    prisma.impersonationSession.update({
      where: { id },
      data: { endedAt: new Date(), revokedById },
    }),
    prisma.session.deleteMany({ where: { id: row.sessionId } }),
  ])
  try {
    await writeAudit({
      collegeId: row.collegeId,
      actorId: revokedById ?? row.superAdminId,
      action: 'IMPERSONATION_ENDED',
      entityType: 'ImpersonationSession',
      entityId: row.id,
      newValue: {
        endedBy,
        impersonationId: row.id,
        impersonatedBy: row.superAdminId,
        targetUserId: row.targetUserId,
        reason: row.reason,
      },
    })
  } catch (error) {
    console.error('IMPERSONATION_ENDED audit failed (session itself ended):', error)
  }
  return { ended: true, superAdminId: row.superAdminId }
}

/**
 * Restore the super-admin's own session cookie from the signed
 * impersonator cookie, after the impersonation ended. Returns the
 * super-admin user id when the stored token still belongs to a live
 * session of that user; null otherwise (cookie missing, tampered, or
 * the session expired meanwhile) — the caller then sends the browser
 * to /login instead. The impersonator cookie is consumed either way:
 * the impersonation is over, so it must not linger.
 *
 * Server Actions only: the cookie is set through Next's mutable
 * cookie store, which is authoritative there. The auth after hook
 * cannot use this — the next-cookies plugin re-applies sign-out's
 * cookie-clear over the store afterwards — so sign-out uses
 * impersonationSignOutHeaders instead (response headers, applied in
 * order after the clear).
 */
export async function restoreSuperAdminSession(superAdminId: string): Promise<string | null> {
  const resolved = await resolveStoredSuperAdminSession(superAdminId)
  if (!resolved) return null
  await setSessionCookie(resolved.token, resolved.maxAgeSeconds)
  return superAdminId
}

/**
 * The sign-out version of the restore, for the better-auth after
 * hook: the Set-Cookie headers that restore the super-admin's
 * session and delete the impersonator cookie. The hook returns them,
 * so they are merged into the response headers AFTER sign-out's own
 * cookie-clear — and the next-cookies plugin then applies clear and
 * restore in that order, so the restore is what the browser keeps.
 * Null when there is nothing to restore (the cookie was still
 * consumed: a stale token must not linger).
 */
export async function impersonationSignOutHeaders(superAdminId: string): Promise<Headers | null> {
  const resolved = await resolveStoredSuperAdminSession(superAdminId)
  if (!resolved) return null
  const ctx = await auth.$context
  const attrs = ctx.authCookies.sessionToken.attributes
  const headers = new Headers()
  headers.append(
    'set-cookie',
    serializeCookie(ctx.authCookies.sessionToken.name, await signCookieValue(resolved.token), {
      ...attrs,
      maxAge: resolved.maxAgeSeconds,
    }),
  )
  headers.append(
    'set-cookie',
    serializeCookie(await impersonatorCookieName(), '', { ...attrs, maxAge: 0 }),
  )
  return headers
}
