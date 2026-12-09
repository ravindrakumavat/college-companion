import 'server-only'

import { APIError, betterAuth } from 'better-auth'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { twoFactor } from 'better-auth/plugins'
import bcrypt from 'bcryptjs'

import { prisma } from './prisma'
import { resetPasswordEmail, sendAuthEmail, verificationEmail } from './email'
import {
  LOCKOUT_MINUTES,
  MAX_LOGIN_ATTEMPTS,
  isLocked,
  recordFailedLogin,
  recordSuccessfulLogin,
} from './auth-lockout'

// Better Auth configuration (Phase 1). Locked stack: better-auth 1.7.30,
// Prisma adapter against our own Neon Postgres, bcrypt passwords.
// See DECISIONS.md — never install next-auth; never use hosted auth.
//
// Multi-college note: email is unique PER college in our schema, but
// better-auth looks users up by email alone. While the product has one
// college this is unambiguous; if the same email ever exists at two
// colleges, sign-in is blocked with MULTIPLE_ACCOUNTS until a college
// picker lands (Phase 2). The hook below enforces this BEFORE
// better-auth's own lookup, so its arbitrary pick can never happen.

// Named constants (no magic numbers).
export const BCRYPT_COST = 10
const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 7 // 7 days
const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24 // 1 day
const VERIFICATION_EXPIRES_IN_SECONDS = 60 * 60 * 24 // 24 hours

const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET
if (!BETTER_AUTH_SECRET && process.env.NODE_ENV === 'production') {
  // Fail loudly at runtime in production; during `next build` (which also
  // sets NODE_ENV=production but never serves traffic) a placeholder keeps
  // the build green — Vercel sets the real secret as an env var.
  console.error(
    'BETTER_AUTH_SECRET is not set — auth will use a placeholder secret and MUST NOT serve traffic.',
  )
}

async function getSignInEmail(ctx: {
  body?: { email?: unknown }
  request?: Request
}): Promise<string | undefined> {
  const bodyEmail = ctx.body?.email
  if (typeof bodyEmail === 'string' && bodyEmail.length > 0) return bodyEmail
  // The parsed body is not always on the hook context for HTTP calls;
  // read the raw request body without consuming it (clone tees the stream).
  const req = ctx.request
  if (req) {
    try {
      const parsed = (await req.clone().json()) as { email?: unknown }
      if (typeof parsed?.email === 'string' && parsed.email.length > 0) {
        return parsed.email
      }
    } catch {
      // Body already consumed or not JSON — nothing to attribute.
    }
  }
  return undefined
}

function clientIp(ctx: { headers?: HeadersInit }): string | null {
  const headers = ctx.headers ? new Headers(ctx.headers) : undefined
  const forwarded = headers?.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() ?? null
  return headers?.get('x-real-ip') ?? null
}

// The hook context type does not declare `path` (the runtime does set it),
// so identify endpoints from the request URL instead.
function isSignInEmailEndpoint(ctx: { request?: Request }): boolean {
  if (!ctx.request) return false
  try {
    return new URL(ctx.request.url).pathname.endsWith('/sign-in/email')
  } catch {
    return false
  }
}

function isTwoFactorDisableEndpoint(ctx: { request?: Request }): boolean {
  if (!ctx.request) return false
  try {
    return new URL(ctx.request.url).pathname.endsWith('/two-factor/disable')
  } catch {
    return false
  }
}

// True while an admin-invited account has not set its first password.
// Invitees get activation copy; everyone else gets the standard copy.
async function isInvitee(userId: string): Promise<boolean> {
  const dbUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { mustSetPassword: true },
  })
  return dbUser?.mustSetPassword === true
}

// Staff and admin roles must keep 2FA enabled. The Settings page calls
// better-auth's /two-factor/disable endpoint directly, so the block has
// to live here — a client-side check would be bypassable. The inner
// getSession call re-enters this hook, but its path is /get-session, so
// neither guard below fires for it — no recursion.
async function blockTwoFactorDisableForStaff(ctx: { headers?: HeadersInit }): Promise<void> {
  const session = await auth.api.getSession({ headers: new Headers(ctx.headers) })
  if (!session?.user) return // no session: the endpoint itself rejects it
  const roles = await prisma.userRole.findMany({
    where: { userId: session.user.id },
    select: { role: true },
  })
  if (roles.some((r) => r.role !== 'STUDENT')) {
    throw new APIError(403, {
      message:
        'Two-factor authentication is required for staff and admin roles and cannot be disabled.',
      code: 'TWO_FACTOR_REQUIRED',
    })
  }
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: 'postgresql' }),
  baseURL: process.env.BETTER_AUTH_URL ?? 'http://localhost:3000',
  secret: BETTER_AUTH_SECRET ?? 'dev-only-placeholder-secret-do-not-use-in-production',
  // Our User model maps the avatar to `avatarUrl`, not `image`.
  user: {
    fields: {
      image: 'avatarUrl',
    },
  },
  session: {
    // Database sessions, 7 days, refreshed after 1 day of activity.
    expiresIn: SESSION_EXPIRES_IN_SECONDS,
    updateAge: SESSION_UPDATE_AGE_SECONDS,
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    // bcrypt (not better-auth's default scrypt) so the seeded demo
    // password hash — and the seed's credential Account rows — verify.
    // The seed stores the SAME bcrypt hash on User.passwordHash and on
    // the credential Account row.
    password: {
      hash: (password) => bcrypt.hash(password, BCRYPT_COST),
      verify: ({ hash, password }) => bcrypt.compare(password, hash),
    },
    sendResetPassword: async ({ user, url }) => {
      const email = resetPasswordEmail({
        name: user.name,
        url,
        isInvite: await isInvitee(user.id),
      })
      await sendAuthEmail({ to: user.email, ...email })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    expiresIn: VERIFICATION_EXPIRES_IN_SECONDS,
    sendVerificationEmail: async ({ user, url }) => {
      const email = verificationEmail({
        name: user.name,
        url,
        isInvite: await isInvitee(user.id),
      })
      await sendAuthEmail({ to: user.email, ...email })
    },
  },
  plugins: [twoFactor()],
  hooks: {
    // Login lockout, enforced before better-auth checks the password.
    // 2FA disable is blocked for staff/admin before the endpoint runs.
    before: async (ctx) => {
      if (isTwoFactorDisableEndpoint(ctx)) {
        await blockTwoFactorDisableForStaff(ctx)
        return
      }
      if (!isSignInEmailEndpoint(ctx)) return
      const email = await getSignInEmail(ctx)
      if (!email) return
      const users = await prisma.user.findMany({ where: { email } })
      if (users.length > 1) {
        throw new APIError(400, {
          message:
            'This email exists at more than one college. Choose your college to sign in (coming soon) or contact your college admin.',
          code: 'MULTIPLE_ACCOUNTS',
        })
      }
      const user = users[0]
      if (!user) return // unknown email: let the endpoint return invalid credentials
      if (!user.isActive) {
        throw new APIError(403, {
          message: 'This account has been deactivated. Contact your college admin.',
          code: 'ACCOUNT_DEACTIVATED',
        })
      }
      if (isLocked(user.lockedUntil)) {
        throw new APIError(423, {
          message: `Account locked after ${MAX_LOGIN_ATTEMPTS} failed attempts. Try again after ${user.lockedUntil?.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} (about ${LOCKOUT_MINUTES} minutes).`,
          code: 'ACCOUNT_LOCKED',
        })
      }
    },
    // Record the outcome of each sign-in attempt (success resets the
    // counter; a 401 increments it and locks at the threshold).
    //
    // IMPORTANT: better-auth's after-hook runner reads `result.headers`
    // on the hook's return value, so this hook must ALWAYS return an
    // object — returning undefined crashes EVERY auth endpoint (the
    // runner has no `?.` here, unlike the before-hook runner). Verified
    // in node_modules/better-auth/dist/api/dispatch.mjs runAfterHooks.
    after: async (ctx) => {
      if (!isSignInEmailEndpoint(ctx)) return {}
      const email = await getSignInEmail(ctx)
      if (!email) return {}
      const users = await prisma.user.findMany({ where: { email } })
      if (users.length !== 1) return {}
      const user = users[0]
      const returned = (ctx as unknown as { context?: { returned?: unknown } }).context
        ?.returned as { statusCode?: unknown } | undefined
      const statusCode =
        returned && typeof returned === 'object' && 'statusCode' in returned
          ? returned.statusCode
          : undefined
      const ip = clientIp(ctx)
      if (typeof statusCode === 'number') {
        // Only a wrong password counts as a failed attempt. Other errors
        // (unverified email, deactivated, locked) must not increment it.
        if (statusCode === 401) {
          await recordFailedLogin(user, ip)
        }
        return {}
      }
      await recordSuccessfulLogin(user, ip)
      return {}
    },
  },
})
