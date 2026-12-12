import type { Role } from '@prisma/client'

// Pure permission predicates (permissions matrix, Phase 1/2), split
// from auth-server.ts so they are unit-testable without a session.
// auth-server.ts keeps the session loading and redirect behaviour.

// Every role except STUDENT must have TOTP two-factor enabled.
export const STAFF_ROLES: Role[] = ['FACULTY', 'HOD', 'COLLEGE_ADMIN', 'SUPER_ADMIN']

export function hasAnyRole(roles: Role[], allowed: Role[]): boolean {
  return allowed.some((r) => roles.includes(r))
}

/** True when this user must have 2FA enabled but does not. */
export function requiresTwoFactorFor(roles: Role[], twoFactorEnabled: boolean): boolean {
  return roles.some((r) => STAFF_ROLES.includes(r)) && !twoFactorEnabled
}

/** A real platform super-admin session (S1): SUPER_ADMIN role, no
 * college, and not an impersonation session. */
export function isSuperAdminSession(input: {
  roles: Role[]
  collegeId: string | null
  impersonating: boolean
}): boolean {
  return input.roles.includes('SUPER_ADMIN') && input.collegeId === null && !input.impersonating
}
