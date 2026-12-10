import 'server-only'

import { prisma } from './prisma'
import type { Prisma } from '@prisma/client'

// DB-backed login lockout (Phase 1). No in-memory rate limiting — Vercel
// serverless makes it unreliable. Attempts are recorded on the User row
// and in the append-only AuditLog; the lock is enforced in better-auth's
// `hooks.before` (see src/lib/auth.ts).

export const MAX_LOGIN_ATTEMPTS = 5
export const LOCKOUT_MINUTES = 15

// The user fields a lockout check needs. Named once; both record functions
// take it instead of repeating the inline shape.
export type LockoutUser = {
  id: string
  collegeId: string | null
  failedLoginAttempts: number
  lockedUntil: Date | null
}

export async function writeAudit({
  collegeId,
  actorId,
  action,
  entityType,
  entityId,
  ipAddress,
  previousValue,
  newValue,
}: {
  collegeId: string | null
  actorId?: string | null
  action: string
  entityType: string
  entityId: string
  ipAddress?: string | null
  previousValue?: Prisma.InputJsonValue
  newValue?: Prisma.InputJsonValue
}): Promise<void> {
  // collegeId is nullable: platform super-admins belong to no college,
  // and their actions are still audit rows — never silently dropped.
  await prisma.auditLog.create({
    data: {
      collegeId,
      actorId: actorId ?? null,
      action,
      entityType,
      entityId,
      ipAddress: ipAddress ?? null,
      previousValue: previousValue ?? undefined,
      newValue: newValue ?? undefined,
    },
  })
}

export function isLocked(lockedUntil: Date | null): boolean {
  return lockedUntil !== null && lockedUntil > new Date()
}

export async function recordFailedLogin(
  user: LockoutUser,
  ipAddress?: string | null,
): Promise<void> {
  const attempts = user.failedLoginAttempts + 1
  const locked = attempts >= MAX_LOGIN_ATTEMPTS
  const lockedUntil = locked ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : user.lockedUntil
  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: attempts, lockedUntil },
  })
  await writeAudit({
    collegeId: user.collegeId,
    actorId: user.id,
    action: locked ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
    entityType: 'User',
    entityId: user.id,
    ipAddress,
    newValue: { attempts, lockedUntil: lockedUntil?.toISOString() ?? null },
  })
}

export async function recordSuccessfulLogin(
  user: LockoutUser,
  ipAddress?: string | null,
): Promise<void> {
  if (user.failedLoginAttempts !== 0 || user.lockedUntil !== null) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    })
  }
  await writeAudit({
    collegeId: user.collegeId,
    actorId: user.id,
    action: 'LOGIN_SUCCESS',
    entityType: 'User',
    entityId: user.id,
    ipAddress,
  })
}
