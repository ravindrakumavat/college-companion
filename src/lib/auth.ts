import 'server-only'

import { APIError, betterAuth, type BetterAuthOptions, type DBAdapter } from 'better-auth'
import { setShouldSkipSessionRefresh } from 'better-auth/api'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { twoFactor } from 'better-auth/plugins'
import bcrypt from 'bcryptjs'

import { prisma } from './prisma'
import {
  decodeVerifyEmailHint,
  findIdsWithHint,
  hintedFindOneWhere,
  resolveNonUniqueUpdate,
  verifyEmailHint,
  type NonUniqueUpdateTarget,
} from './auth-adapter'
import { SITE_URL } from './site'
import { resetPasswordEmail, sendAuthEmail, verificationEmail, type SendEmailResult } from './email'
import { bestEffort } from './action-result'
import { parseCollegeSettings } from './college-settings'
// NOTE on the import below: impersonation.ts imports `auth` from this
// file, so this is a cycle — it is safe because both sides only use
// each other's bindings inside functions called after module
// evaluation (the hooks here; the session mechanics there). Neither
// module dereferences the other at top level. The hook needs the
// end/restore helpers: sign-out during impersonation must end the
// row and restore the super-admin, and that cannot live anywhere
// else (the after hook is the only code that runs after sign-out).
import {
  endImpersonationSession,
  impersonationSignOutHeaders,
  verifySignedCookieValue,
} from './impersonation'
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
// so identify endpoints from the request URL instead — falling back
// to `ctx.path` for direct auth.api calls, which carry no request.
function endpointPath(ctx: { request?: Request; path?: string }): string {
  if (typeof ctx.path === 'string' && ctx.path) return ctx.path
  if (!ctx.request) return ''
  try {
    return new URL(ctx.request.url).pathname
  } catch {
    return ''
  }
}

function isSignInEmailEndpoint(ctx: { request?: Request; path?: string }): boolean {
  return endpointPath(ctx).endsWith('/sign-in/email')
}

function isTwoFactorDisableEndpoint(ctx: { request?: Request; path?: string }): boolean {
  return endpointPath(ctx).endsWith('/two-factor/disable')
}

function isChangePasswordEndpoint(ctx: { request?: Request; path?: string }): boolean {
  return endpointPath(ctx).endsWith('/change-password')
}

function isVerifyEmailEndpoint(ctx: { request?: Request; path?: string }): boolean {
  return endpointPath(ctx).endsWith('/verify-email')
}

// Stash the token's userId/email as the adapter disambiguation hint
// (see auth-adapter.ts for the trust reasoning). enterWith persists
// into the endpoint because dispatch runs hooks + endpoint in one
// async context; the after hook clears it.
function stashVerifyEmailHint(ctx: { request?: Request; query?: { token?: unknown } }): void {
  let token: unknown = ctx.query?.token
  if (typeof token !== 'string' && ctx.request) {
    try {
      token = new URL(ctx.request.url).searchParams.get('token') ?? undefined
    } catch {
      token = undefined
    }
  }
  const hint = decodeVerifyEmailHint(token)
  if (hint) verifyEmailHint.enterWith(hint)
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

// Delivery-log row for an auth email (Phase 3, C2): invite / verify /
// reset attempts are logged like notification email, when the user
// belongs to a college. bestEffort — logging never breaks auth. The
// email body is NOT stored (it carries the activation/reset link);
// title + status + reason answer "was it sent?" without keeping a
// live credential in the log.
async function logAuthEmailDelivery(input: {
  userId: string
  event: 'auth:verification' | 'auth:reset'
  subject: string
  result: SendEmailResult | { status: 'failed'; reason: string }
}): Promise<void> {
  await bestEffort('auth email delivery log', async () => {
    const dbUser = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { collegeId: true },
    })
    if (!dbUser?.collegeId) return
    await prisma.notificationDelivery.create({
      data: {
        collegeId: dbUser.collegeId,
        userId: input.userId,
        channel: 'EMAIL',
        event: input.event,
        title: input.subject,
        status:
          input.result.status === 'sent'
            ? 'SENT'
            : input.result.status === 'logged'
              ? 'LOGGED'
              : 'FAILED',
        reason: input.result.status === 'sent' ? null : input.result.reason,
        providerId: input.result.status === 'sent' ? input.result.providerId : null,
        sentAt: input.result.status === 'sent' ? new Date() : null,
      },
    })
  })
}

async function sendLoggedAuthEmail(input: {
  user: { id: string; email: string }
  event: 'auth:verification' | 'auth:reset'
  email: { subject: string; html: string; text: string }
}): Promise<void> {
  try {
    // Tenant sender identity (E3): used only when the college's
    // domain is platform-verified; lookup failure = global sender.
    const branding = await prisma.user
      .findUnique({
        where: { id: input.user.id },
        select: { college: { select: { settings: true } } },
      })
      .then((u) => parseCollegeSettings(u?.college?.settings).branding)
      .catch(() => undefined)
    const result = await sendAuthEmail({ to: input.user.email, ...input.email, branding })
    await logAuthEmailDelivery({
      userId: input.user.id,
      event: input.event,
      subject: input.email.subject,
      result,
    })
  } catch (error) {
    await logAuthEmailDelivery({
      userId: input.user.id,
      event: input.event,
      subject: input.email.subject,
      result: {
        status: 'failed',
        reason: error instanceof Error ? error.message : 'Auth email failed.',
      },
    })
    throw error
  }
}

function isSignOutEndpoint(ctx: { request?: Request; path?: string }): boolean {
  return endpointPath(ctx).endsWith('/sign-out')
}

// SSO config hooks (Phase 3, C4). Google/Microsoft are registered only
// when their client id + secret env vars are present — with no vars the
// providers do not exist and the login page shows no buttons, so no
// real SSO tenant is required to run the app. When a college does plug
// keys in, sign-in is fail-closed (see DECISIONS.md, Phase 3 C4):
// `disableSignUp` means an SSO identity whose email has no existing
// user is refused ("signup disabled") — SSO can never create an
// open-registration account. Implicit linking to an existing user
// additionally requires the provider-verified email AND the local
// account's emailVerified (Better Auth defaults; trustedProviders is
// deliberately left empty), so invite-pending accounts
// (mustSetPassword, emailVerified false) cannot be claimed via SSO.
// The session-create guard below covers what the before hook cannot
// see on the OAuth callback path (deactivated, suspended college,
// multi-college email, TOTP users).
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET
const MICROSOFT_CLIENT_ID = process.env.MICROSOFT_CLIENT_ID
const MICROSOFT_CLIENT_SECRET = process.env.MICROSOFT_CLIENT_SECRET

/** Which SSO providers are configured — the login page renders a
 * "Continue with …" button per true flag and nothing otherwise. */
export const ssoProviders = {
  google: Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET),
  microsoft: Boolean(MICROSOFT_CLIENT_ID && MICROSOFT_CLIENT_SECRET),
}

const socialProviders = {
  ...(ssoProviders.google
    ? {
        google: {
          clientId: GOOGLE_CLIENT_ID as string,
          clientSecret: GOOGLE_CLIENT_SECRET as string,
          disableSignUp: true,
          disableImplicitSignUp: true,
          requireEmailVerification: true,
        },
      }
    : {}),
  ...(ssoProviders.microsoft
    ? {
        microsoft: {
          clientId: MICROSOFT_CLIENT_ID as string,
          clientSecret: MICROSOFT_CLIENT_SECRET as string,
          // Optional tenant pin: without it Better Auth uses the
          // "common" authority (any Microsoft account). A college with
          // its own Entra tenant sets MICROSOFT_TENANT_ID to restrict
          // sign-in to that tenant.
          ...(process.env.MICROSOFT_TENANT_ID ? { tenantId: process.env.MICROSOFT_TENANT_ID } : {}),
          disableSignUp: true,
          disableImplicitSignUp: true,
          requireEmailVerification: true,
        },
      }
    : {}),
}

// The OAuth callback path creates the session inside Better Auth, so
// the email-based before-hook checks (deactivated, suspended college,
// multi-college email) never run for SSO. This guard runs at session
// creation for social sign-ins only and refuses (returning false →
// "unable to create session" error redirect, no session row) when:
// - the account is deactivated or still invite-pending
//   (mustSetPassword — activation must happen via the invite link);
// - the user's college is suspended (same rule as password sign-in);
// - the email exists at more than one college (Better Auth's
//   findUserByEmail would otherwise pick one arbitrarily — the same
//   MULTIPLE_ACCOUNTS refusal as password sign-in);
// - the user has TOTP two-factor enabled: the two-factor plugin only
//   challenges credential sign-ins, so a social session would skip
//   the second factor. TOTP users (all staff/admin, by policy) sign
//   in with password + code until an IdP MFA-claim check lands with a
//   real tenant. Credential sign-in and impersonation session
//   creation are untouched (different endpoint paths).
async function socialSessionAllowed(
  session: { userId?: unknown },
  context: { path?: string } | null,
): Promise<boolean> {
  const path = context?.path ?? ''
  const isSocial = path.includes('/callback/') || path.endsWith('/sign-in/social')
  if (!isSocial) return true
  if (typeof session.userId !== 'string') return false
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      email: true,
      isActive: true,
      mustSetPassword: true,
      twoFactorEnabled: true,
      collegeId: true,
      college: { select: { status: true } },
    },
  })
  if (!user || !user.isActive || user.mustSetPassword || user.twoFactorEnabled) return false
  if (user.college?.status === 'SUSPENDED') return false
  // Plan gate (E1): SSO is a Pro feature. Trial/legacy colleges keep
  // access (featureAllowed semantics); password sign-in is unaffected.
  if (user.collegeId) {
    const { collegeHasFeature } = await import('./subscription')
    if (!(await collegeHasFeature(user.collegeId, 'sso'))) return false
  }
  const sameEmail = await prisma.user.count({ where: { email: user.email } })
  return sameEmail === 1
}

// Raw better-auth endpoints that mutate the signed-in user's account
// or sessions without a password, plus the 2FA mutations (password-
// gated today, same class — a support session must never be able to
// change the target's account security: enabling 2FA hands the
// impersonator the target's TOTP secret, regenerating backup codes
// invalidates the target's recovery codes, and get-totp-uri discloses
// the secret). Blocked whenever the session's token was ever a
// support token (active, ended, or expired). Reads (get-session,
// list-sessions) and the sign-in / verification / reset flows pass
// through: a stale cookie must never brick re-login, and those flows
// do not mutate the account. /two-factor/disable and
// /change-password are handled by the existing branches below for an
// active session (specific messages); the expired-session list adds
// them, so an ended token cannot replay them either.
const IMPERSONATION_BLOCKED_SUFFIXES = [
  '/revoke-sessions',
  '/revoke-session',
  '/revoke-other-sessions',
  '/update-user',
  '/two-factor/enable',
  '/two-factor/generate-backup-codes',
  '/two-factor/get-totp-uri',
]
const EXPIRED_IMPERSONATION_BLOCKED_SUFFIXES = [
  ...IMPERSONATION_BLOCKED_SUFFIXES,
  '/two-factor/disable',
  '/change-password',
]

// The impersonation behind one request, resolved from its session
// cookie. `active` is false once the row is ended or past expiresAt
// — the token must still never mutate the account.
type RequestImpersonation = {
  id: string
  sessionId: string
  targetUserId: string
  superAdminId: string
  active: boolean
}

// The impersonation behind the request's session cookie, if any.
// Resolved WITHOUT calling auth.api.getSession (S1 fix round): a
// getSession dispatch would run this hook again, and its refresh
// would extend the impersonation session's Better Auth row — the
// hole this fix closes. Instead the signed cookie is read directly
// (same signing scheme as impersonation.ts) and the row is looked up
// by session id. The row is returned whatever its state (active,
// ended, expired): a token that was ever a support token can never
// do account-security mutations.
async function getRequestImpersonation(ctx: {
  headers?: HeadersInit
  request?: Request
  context?: {
    secret?: string
    authCookies?: { sessionToken?: { name?: string } }
  }
}): Promise<RequestImpersonation | null> {
  const cookieName = ctx.context?.authCookies?.sessionToken?.name
  if (!cookieName) return null
  const headers = ctx.headers ? new Headers(ctx.headers) : ctx.request?.headers
  const cookieHeader = headers?.get('cookie')
  if (!cookieHeader) return null
  const raw = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1)
  if (!raw) return null
  const token = await verifySignedCookieValue(raw)
  if (!token) return null
  const baSession = await prisma.session.findUnique({
    where: { token },
    select: { id: true, userId: true },
  })
  if (!baSession) return null
  const imp = await prisma.impersonationSession.findUnique({
    where: { sessionId: baSession.id },
    select: { id: true, targetUserId: true, superAdminId: true, endedAt: true, expiresAt: true },
  })
  if (!imp) return null
  return {
    id: imp.id,
    sessionId: baSession.id,
    targetUserId: imp.targetUserId,
    superAdminId: imp.superAdminId,
    active: imp.endedAt === null && imp.expiresAt > new Date(),
  }
}

// True while the current session is an impersonation session (S1):
// its id has an active ImpersonationSession row behind it. Used to
// block account-security changes that would let a support session lock
// the target user out of their own account (2FA disable, password
// change).
async function isImpersonationSession(ctx: { headers?: HeadersInit }): Promise<boolean> {
  const imp = await getRequestImpersonation(ctx)
  return imp?.active === true
}

// The before hook stashes the impersonation behind a sign-out here
// (same `ctx.context` object the after hook reads — the dispatch
// runner shallow-copies the context, so the inner object is shared).
// The after hook then ends the row and restores the super-admin.
const SIGN_OUT_STASH_KEY = '__impersonationSignOut'

function stashImpersonationSignOut(ctx: { context?: object }, imp: RequestImpersonation): void {
  const inner = ctx.context as Record<string, unknown> | undefined
  if (!inner) return
  inner[SIGN_OUT_STASH_KEY] = {
    id: imp.id,
    superAdminId: imp.superAdminId,
    targetUserId: imp.targetUserId,
  }
}

function readImpersonationSignOut(ctx: { context?: object }): {
  id: string
  superAdminId: string
  targetUserId: string
} | null {
  const inner = ctx.context as Record<string, unknown> | undefined
  const stashed = inner?.[SIGN_OUT_STASH_KEY] as
    { id: string; superAdminId: string; targetUserId: string } | undefined
  if (!stashed || typeof stashed.id !== 'string') return null
  return stashed
}

// Sign-out during an impersonation session (after hook): the
// impersonation ends — the row is marked ended (ended by the target
// user, whose session signed out) so the tenant list stops showing
// it as active — and the super-admin's session is restored via
// response headers (see impersonationSignOutHeaders). Best-effort
// throughout: sign-out itself already succeeded, so a failure here
// only means the super-admin signs in again.
async function endImpersonationOnSignOut(ctx: { context?: object }): Promise<Headers | null> {
  const stashed = readImpersonationSignOut(ctx)
  if (!stashed) return null
  try {
    await endImpersonationSession(stashed.id, 'target-user', stashed.targetUserId)
  } catch (error) {
    console.error('Ending the impersonation on sign-out failed:', error)
  }
  try {
    return await impersonationSignOutHeaders(stashed.superAdminId)
  } catch (error) {
    console.error('Restoring the super-admin session on sign-out failed:', error)
    return null
  }
}

// Staff and admin roles must keep 2FA enabled. The Settings page calls
// better-auth's /two-factor/disable endpoint directly, so the block has
// to live here — a client-side check would be bypassable.
async function blockTwoFactorDisableForStaff(ctx: { headers?: HeadersInit }): Promise<void> {
  // An impersonation session cannot disable 2FA at all — not even for
  // a student target (S1): the support session must never change the
  // target's account security.
  if (await isImpersonationSession(ctx)) {
    throw new APIError(403, {
      message: 'Cannot change two-factor settings during a support session.',
      code: 'IMPERSONATION_ACTIVE',
    })
  }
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
  // Wrapped adapter: Better Auth updates users by email alone (email
  // verification), but our email is only unique per college, so the
  // prisma adapter's unique-update path 500s. Intercept those updates,
  // resolve the row id, rewrite the where to id. See auth-adapter.ts.
  database: (options: BetterAuthOptions) => {
    const adapter = prismaAdapter(prisma, { provider: 'postgresql' })(options)
    const findIds = async (target: NonUniqueUpdateTarget) => {
      const equals = target.insensitive
        ? { equals: target.value, mode: 'insensitive' as const }
        : target.value
      // take: 2 — only need to distinguish 0 / 1 / many.
      const plainFindIds = async (t: NonUniqueUpdateTarget) => {
        if (t.model === 'user') {
          return prisma.user.findMany({ where: { email: equals }, select: { id: true }, take: 2 })
        }
        return prisma.verification.findMany({
          where: { identifier: equals },
          select: { id: true },
          take: 2,
        })
      }
      // Verify-email hint picks the token's own row among duplicate
      // emails; everything else keeps refuse-to-guess.
      return findIdsWithHint(
        target,
        verifyEmailHint.getStore(),
        (id) => prisma.user.findUnique({ where: { id }, select: { id: true, email: true } }),
        plainFindIds,
      )
    }
    return {
      ...adapter,
      // findUserByEmail during verify-email: narrow to the hinted row
      // so another college's same-email account is never returned.
      findOne: async (args: Parameters<DBAdapter['findOne']>[0] & { modelKey?: string }) => {
        const where = hintedFindOneWhere(args, verifyEmailHint.getStore())
        return adapter.findOne(where ? { ...args, where } : args)
      },
      // modelKey is passed at runtime but absent from DBAdapter's
      // update signature.
      update: async (args: Parameters<DBAdapter['update']>[0] & { modelKey?: string }) => {
        const resolved = await resolveNonUniqueUpdate(args, findIds)
        if (resolved.kind === 'not-found') return null
        if (resolved.kind === 'rewrite') return adapter.update({ ...args, where: resolved.where })
        return adapter.update(args)
      },
    }
  },
  // Auth callback + emailed-link base. BETTER_AUTH_URL wins when set;
  // otherwise the APP_URL-derived SITE_URL in production (so attaching
  // the real domain is one env change) and localhost in development.
  baseURL:
    process.env.BETTER_AUTH_URL ??
    (process.env.NODE_ENV === 'production' ? SITE_URL : 'http://localhost:3000'),
  secret: BETTER_AUTH_SECRET ?? 'dev-only-placeholder-secret-do-not-use-in-production',
  // SSO hooks (C4): empty object when no provider env vars are set.
  socialProviders,
  databaseHooks: {
    session: {
      create: {
        before: async (session, context) =>
          socialSessionAllowed(session, context as { path?: string } | null),
      },
    },
  },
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
      await sendLoggedAuthEmail({ user, event: 'auth:reset', email })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Invite activation depends on this: the emailed link must verify
    // AND sign the invitee in before landing on /activate, which
    // requires a session. Without it the email is marked verified,
    // /activate bounces to /login, and the invitee — whose password
    // is a random placeholder — can never get in.
    autoSignInAfterVerification: true,
    expiresIn: VERIFICATION_EXPIRES_IN_SECONDS,
    sendVerificationEmail: async ({ user, url }) => {
      const email = verificationEmail({
        name: user.name,
        url,
        isInvite: await isInvitee(user.id),
      })
      await sendLoggedAuthEmail({ user, event: 'auth:verification', email })
    },
  },
  // Rate limits (Phase 4, D2). Better Auth enables its limiter in
  // production by default, keyed by IP + path, with special rules
  // of 3 sign-ins per 10s and 3 reset emails per 60s PER IP. Behind
  // a college NAT (a whole lab / hostel on one public IP) that
  // locks out legitimate students, so the per-IP rules here are
  // deliberately generous flood guards only. The real brute-force
  // defence is per-account: the DB lockout above (5 failures →
  // 15 min, hooks.before) cannot be diluted by NAT or serverless
  // instances. Storage stays in-memory (per instance on Vercel);
  // database storage would need a RateLimit model + migration and
  // adds a DB write to every auth request — revisit if abuse is
  // ever observed (docs/security.md).
  rateLimit: {
    enabled: true,
    window: 60,
    max: 300,
    customRules: {
      // ~5 sign-ins/second sustained from one IP: far above a lab
      // of students signing in, far below a credential-stuffing run
      // (which the per-account lockout stops anyway).
      '/sign-in/email': { window: 60, max: 300 },
      '/sign-up/email': { window: 60, max: 60 },
      // Email-sending endpoints: bound mail-bombing from one IP
      // without blocking a hostel's worth of genuine resets.
      '/request-password-reset': { window: 60, max: 30 },
      '/send-verification-email': { window: 60, max: 30 },
      '/change-password': { window: 60, max: 60 },
      '/two-factor/verify-totp': { window: 60, max: 120 },
    },
  },
  plugins: [twoFactor()],
  hooks: {
    // Login lockout, enforced before better-auth checks the password.
    // 2FA disable is blocked for staff/admin before the endpoint runs.
    // Password change is blocked during an impersonation session (S1).
    // The impersonation gate below runs first for every endpoint (S1
    // fix round): it stops the session refresh from extending an
    // impersonation session, blocks the raw account-security
    // endpoints a support token must never reach, and stashes a
    // sign-out for the after hook.
    before: async (ctx) => {
      if (isVerifyEmailEndpoint(ctx)) {
        stashVerifyEmailHint(ctx as { request?: Request; query?: { token?: unknown } })
      }
      // Impersonation gate (S1 fix round). A token that was ever a
      // support token can never mutate the target's account — not
      // while active, and not after the session ended or expired,
      // when the row check in loadSession no longer applies and the
      // raw endpoints have no guard of their own. Reads and the
      // sign-in flows pass through.
      const imp = await getRequestImpersonation(ctx)
      if (imp) {
        // Never extend an impersonation session: better-auth's
        // getSession refreshes any session whose expiry is within a
        // day of the 7-day window, which would rewrite this row's
        // 30-minute expiry to 7 days on the first loadSession after
        // the swap. Skipping the refresh is per-request and
        // per-session (public better-auth/api export); the global
        // disableSessionRefresh stays unset, so other users'
        // sessions refresh normally. Best-effort — if the request
        // has no request-state store, the refresh proceeds and the
        // row check in loadSession still enforces expiry.
        try {
          await setShouldSkipSessionRefresh(true)
        } catch {
          // ignore — expiry is still enforced by the row check
        }
        if (isSignOutEndpoint(ctx)) {
          // The endpoint deletes the session; the after hook ends
          // the row and restores the super-admin. (`context` is on
          // the runtime object — the hook type does not declare it —
          // so this is cast, like the after hook's `returned` read.)
          stashImpersonationSignOut(ctx as unknown as { context?: object }, imp)
          return
        }
        const path = endpointPath(ctx)
        const blocked = imp.active
          ? IMPERSONATION_BLOCKED_SUFFIXES
          : EXPIRED_IMPERSONATION_BLOCKED_SUFFIXES
        if (blocked.some((suffix) => path.endsWith(suffix))) {
          throw new APIError(403, {
            message: imp.active
              ? 'This cannot be changed during a support session.'
              : 'This support session has ended — sign in again to continue.',
            code: imp.active ? 'IMPERSONATION_ACTIVE' : 'IMPERSONATION_ENDED',
          })
        }
      }
      if (isTwoFactorDisableEndpoint(ctx)) {
        await blockTwoFactorDisableForStaff(ctx)
        return
      }
      if (isChangePasswordEndpoint(ctx)) {
        // Changing the target's password during a support session
        // would lock the real user out of their own account (S1).
        if (await isImpersonationSession(ctx)) {
          throw new APIError(403, {
            message: 'Cannot change the password during a support session.',
            code: 'IMPERSONATION_ACTIVE',
          })
        }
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
      // A suspended college is read-only, never deleted — but its users
      // cannot sign in at all (S1). Existing sessions are rejected in
      // loadSession, so a suspension also signs everyone out.
      if (user.collegeId) {
        const college = await prisma.college.findUnique({
          where: { id: user.collegeId },
          select: { status: true },
        })
        if (college?.status === 'SUSPENDED') {
          throw new APIError(403, {
            message: "Your college's access is suspended — contact support.",
            code: 'COLLEGE_SUSPENDED',
          })
        }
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
      if (isVerifyEmailEndpoint(ctx)) verifyEmailHint.enterWith(undefined)
      // Sign-out during impersonation ends the row and restores the
      // super-admin (S1 fix round). The returned headers are merged
      // into the response — see endImpersonationOnSignOut.
      if (isSignOutEndpoint(ctx)) {
        const headers = await endImpersonationOnSignOut(ctx as unknown as { context?: object })
        return headers ? { headers } : {}
      }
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
