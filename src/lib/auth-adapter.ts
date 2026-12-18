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
