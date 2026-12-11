import 'server-only'

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

import { prisma } from './prisma'
import { SITE_URL } from './site'

// Calendar subscribe feed tokens (Phase 3, C4).
//
// Google/Outlook calendar subscriptions poll a URL with no session
// cookie, so the URL itself carries the credential: a token of the
// form `<base64url(userId)>.<base64url(HMAC)>` where the HMAC is
// SHA-256 keyed by BETTER_AUTH_SECRET over
// `calendar-feed:<userId>:<nonce>`. The nonce lives in
// User.notificationPrefs JSON (`calendarFeedNonce`) — no schema change
// — and regenerating it in Settings rotates the token: every
// previously shared URL stops working immediately. The token grants
// read access to that one student's timetable only; it is not a
// session and cannot call any other endpoint.
//
// Before any regeneration the nonce is absent and treated as '' — the
// token is still unforgeable without the server secret, and the first
// regeneration starts the rotation history.

const NONCE_KEY = 'calendarFeedNonce'

function feedSecret(): string {
  // Same fallback contract as auth.ts: production must set the real
  // secret; the placeholder only keeps local builds/dev working.
  return process.env.BETTER_AUTH_SECRET ?? 'dev-only-placeholder-secret-do-not-use-in-production'
}

function nonceFromPrefs(prefs: unknown): string {
  if (prefs && typeof prefs === 'object' && NONCE_KEY in prefs) {
    const value = (prefs as Record<string, unknown>)[NONCE_KEY]
    if (typeof value === 'string') return value
  }
  return ''
}

function sign(userId: string, nonce: string): string {
  return createHmac('sha256', feedSecret())
    .update(`calendar-feed:${userId}:${nonce}`)
    .digest('base64url')
}

export function calendarFeedToken(userId: string, nonce: string): string {
  return `${Buffer.from(userId, 'utf8').toString('base64url')}.${sign(userId, nonce)}`
}

export function calendarFeedUrl(userId: string, nonce: string): string {
  return `${SITE_URL}/api/timetable/feed/${calendarFeedToken(userId, nonce)}`
}

/** The current subscribe URL for a user (reads their stored nonce). */
export async function getCalendarFeedUrl(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { notificationPrefs: true },
  })
  return calendarFeedUrl(userId, nonceFromPrefs(user?.notificationPrefs))
}

/**
 * Rotate the user's feed nonce (merging into notificationPrefs so the
 * other preference keys survive) and return the new subscribe URL.
 * Every previously issued URL dies the moment this commits.
 */
export async function rotateCalendarFeed(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { notificationPrefs: true },
  })
  const prefs =
    user?.notificationPrefs && typeof user.notificationPrefs === 'object'
      ? (user.notificationPrefs as Record<string, unknown>)
      : {}
  const nonce = randomBytes(24).toString('base64url')
  await prisma.user.update({
    where: { id: userId },
    data: { notificationPrefs: { ...prefs, [NONCE_KEY]: nonce } },
  })
  return calendarFeedUrl(userId, nonce)
}

/**
 * Resolve a feed token to its user id, or null. Every failure —
 * malformed token, unknown user, wrong signature, deactivated or
 * invite-pending account, suspended college — returns null so the
 * route answers a uniform 404 and leaks nothing about which part
 * failed.
 */
export async function verifyCalendarFeedToken(token: string): Promise<string | null> {
  const [encodedId, signature, ...rest] = token.split('.')
  if (!encodedId || !signature || rest.length > 0) return null
  let userId: string
  try {
    userId = Buffer.from(encodedId, 'base64url').toString('utf8')
  } catch {
    return null
  }
  if (!userId) return null
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      isActive: true,
      mustSetPassword: true,
      notificationPrefs: true,
      college: { select: { status: true } },
    },
  })
  if (!user || !user.isActive || user.mustSetPassword) return null
  if (user.college?.status === 'SUSPENDED') return null
  const expected = Buffer.from(sign(user.id, nonceFromPrefs(user.notificationPrefs)), 'utf8')
  const given = Buffer.from(signature, 'utf8')
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
  return user.id
}
