import { AsyncLocalStorage } from 'node:async_hooks'

import type { Where } from 'better-auth'

// Better Auth assumes `user.email` is globally unique; ours is compound-
// unique per college (@@unique([collegeId, email])). Its prisma adapter
// therefore treats an update-by-email as a unique update and calls
// prisma.user.update({ where: { email } }), which Prisma rejects —
// email verification (internalAdapter.updateUserByEmail) 500'd on every
// click. Same shape for `verification.identifier` (indexed, not unique;
// only the email-OTP / phone plugins update by it today, neither used
// here, but the guard is free).
//
// The wrapper in auth.ts intercepts exactly those single-condition
// updates, resolves the row id first, and rewrites the where to id —
// a real unique field. Everything else passes through untouched.

const NON_UNIQUE_UPDATE_FIELDS: Record<string, string> = {
  user: 'email',
  verification: 'identifier',
}

export type NonUniqueUpdateTarget = {
  model: string
  field: string
  value: string
  insensitive: boolean
}

export type AdapterUpdateArgs = {
  model: string
  modelKey?: string
  where: Where[]
}

export function detectNonUniqueUpdate(args: AdapterUpdateArgs): NonUniqueUpdateTarget | null {
  const model = args.modelKey ?? args.model
  const field = NON_UNIQUE_UPDATE_FIELDS[model]
  if (!field || args.where.length !== 1) return null
  const [condition] = args.where
  if (condition.field !== field) return null
  if (condition.operator && condition.operator !== 'eq') return null
  if (condition.connector && condition.connector !== 'AND') return null
  if (typeof condition.value !== 'string') return null
  return {
    model,
    field,
    value: condition.value,
    // Emails are matched case-insensitively (Better Auth lowercases the
    // value; stored rows are lowercased at invite time, but imported
    // rows may not be). Verification identifiers are exact tokens.
    insensitive: model === 'user' || condition.mode === 'insensitive',
  }
}

export type FindIds = (target: NonUniqueUpdateTarget) => Promise<{ id: string }[]>

export type ResolvedUpdate =
  { kind: 'passthrough' } | { kind: 'not-found' } | { kind: 'rewrite'; where: Where[] }

export async function resolveNonUniqueUpdate(
  args: AdapterUpdateArgs,
  findIds: FindIds,
): Promise<ResolvedUpdate> {
  const target = detectNonUniqueUpdate(args)
  if (!target) return { kind: 'passthrough' }
  const rows = await findIds(target)
  if (rows.length === 0) return { kind: 'not-found' }
  if (rows.length > 1) {
    // Same email at two colleges: known unsupported case (sign-in blocks
    // with MULTIPLE_ACCOUNTS). Never guess which college's account a
    // verification link belongs to.
    throw new Error(
      `Cannot update ${target.model} by ${target.field}: multiple rows match. ` +
        'Refusing to pick one arbitrarily.',
    )
  }
  return { kind: 'rewrite', where: [{ field: 'id', value: rows[0].id }] }
}

// ---------------------------------------------------------------------------
// Verify-email disambiguation hint.
//
// When the same email exists at multiple colleges, resolving update-by-
// email must not guess — but the verification token itself carries the
// userId (Better Auth mints it with extraPayload { userId }), so the
// intended row is known. The before hook in auth.ts decodes the token
// payload WITHOUT verifying it and stashes { userId, email } here via
// enterWith (hooks.before cannot wrap endpoint execution, but dispatch
// runs hooks and endpoint sequentially in one async context, so the
// store persists into the endpoint; the after hook clears it).
//
// Trust reasoning: the hint is never an auth decision. Better Auth
// verifies the token signature + expiry, and checks parsed.userId
// against the user it found, before any update runs. The hint only
// picks among rows that already match the token's email — a forged
// hint either matches no row (fall through to the refuse-to-guess
// path) or points at a row Better Auth then rejects on userId
// mismatch. It can never cause an update BA would not otherwise do.
// ---------------------------------------------------------------------------

export type VerifyEmailHint = { userId: string; email: string }

export const verifyEmailHint = new AsyncLocalStorage<VerifyEmailHint | undefined>()

/** Decode (not verify) a JWT payload's userId/email, or null. */
export function decodeVerifyEmailHint(token: unknown): VerifyEmailHint | null {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      userId?: unknown
      email?: unknown
    }
    if (typeof payload.userId !== 'string' || !payload.userId) return null
    if (typeof payload.email !== 'string' || !payload.email) return null
    return { userId: payload.userId, email: payload.email }
  } catch {
    return null
  }
}

function hintAppliesToEmail(
  hint: VerifyEmailHint | undefined,
  email: string,
): hint is VerifyEmailHint {
  return !!hint && hint.email.toLowerCase() === email.toLowerCase()
}

export type FindUserById = (id: string) => Promise<{ id: string; email: string } | null>

/**
 * findIds with the verify-email hint: for a user-by-email target whose
 * email matches the hint, resolve the hinted row directly (confirming
 * its stored email matches). Anything else — no hint, email mismatch,
 * hinted row gone or email differs — falls through to the plain
 * finder, preserving the refuse-to-guess behaviour.
 */
export async function findIdsWithHint(
  target: NonUniqueUpdateTarget,
  hint: VerifyEmailHint | undefined,
  findUserById: FindUserById,
  findIds: FindIds,
): Promise<{ id: string }[]> {
  if (target.model === 'user' && hintAppliesToEmail(hint, target.value)) {
    const row = await findUserById(hint.userId)
    if (row && row.email.toLowerCase() === target.value.toLowerCase()) {
      return [{ id: row.id }]
    }
  }
  return findIds(target)
}

/**
 * Better Auth's findUserByEmail is a findOne on user by email alone —
 * with duplicate emails it can return another college's row, and the
 * verify route then rejects the token on userId mismatch. When the
 * hint applies, narrow that lookup to the hinted id as well.
 * Returns the rewritten where, or null to pass through untouched.
 */
export function hintedFindOneWhere(
  args: AdapterUpdateArgs,
  hint: VerifyEmailHint | undefined,
): Where[] | null {
  const target = detectNonUniqueUpdate(args)
  if (!target || target.model !== 'user') return null
  if (!hintAppliesToEmail(hint, target.value)) return null
  return [...args.where, { field: 'id', value: hint.userId }]
}
