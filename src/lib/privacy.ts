// Privacy helpers (Phase 4, D3) — pure functions, unit-tested.
//
// Anonymisation is how a fulfilled deletion request honours both
// DPDP erasure and the product's never-hard-delete rule for
// attendance/grades/complaints: the person becomes unidentifiable,
// the academic rows keep their foreign keys and aggregate meaning.

/** Field mapping applied to the User row when a deletion request is
 * fulfilled. Email/roll become unique-per-user tombstones (the
 * [collegeId, email] and [collegeId, rollNumber] uniques still
 * hold), contact/profile fields are cleared, the account is
 * deactivated and soft-deleted. Credentials, sessions, TOTP and
 * push subscriptions are deleted separately in the same
 * transaction (src/lib/actions/privacy.ts). */
export function anonymisedUserFields(userId: string, now: Date) {
  return {
    name: 'Deleted user',
    email: `deleted-${userId}@deleted.invalid`,
    rollNumber: null,
    phone: null,
    address: null,
    avatarUrl: null,
    passwordHash: null,
    emailVerified: false,
    twoFactorEnabled: false,
    mustSetPassword: false,
    notificationPrefs: {},
    failedLoginAttempts: 0,
    lockedUntil: null,
    isActive: false,
    deletedAt: now,
  }
}

/** True when the email is an anonymisation tombstone. */
export function isAnonymisedEmail(email: string): boolean {
  return email.endsWith('@deleted.invalid')
}

// ---------------------------------------------------------------------------
// Data export document shape
// ---------------------------------------------------------------------------

export type ExportParts = {
  exportedAt: Date
  profile: Record<string, unknown>
  roles: string[]
  enrolments: unknown[]
  attendance: unknown[]
  grades: unknown[]
  submissions: unknown[]
  complaints: unknown[]
  notificationPrefs: unknown
  dataRequests: unknown[]
}

/** Assemble the self-serve export JSON. Pure so the shape is
 * unit-tested; the queries live in src/lib/data-export.ts and are
 * own-data only. Dates serialise to ISO strings. */
export function buildExportDocument(parts: ExportParts) {
  return {
    format: 'college-companion-export/v1',
    exportedAt: parts.exportedAt.toISOString(),
    profile: parts.profile,
    roles: parts.roles,
    enrolments: parts.enrolments,
    attendance: parts.attendance,
    grades: parts.grades,
    submissions: parts.submissions,
    complaints: parts.complaints,
    notificationPrefs: parts.notificationPrefs,
    dataRequests: parts.dataRequests,
    notes: [
      'Grades include released grades only; unreleased grades are not visible to students and are excluded.',
      'File contents are not included; submission entries carry file metadata only.',
      'Attendance, grades and complaint records are also held by your college as academic records.',
    ],
  }
}

/** One export per user per rolling 24 hours. */
export const EXPORT_MIN_INTERVAL_MS = 24 * 60 * 60 * 1000

export function exportAllowed(lastExportAt: Date | null, now: Date): boolean {
  if (!lastExportAt) return true
  return now.getTime() - lastExportAt.getTime() >= EXPORT_MIN_INTERVAL_MS
}

// ---------------------------------------------------------------------------
// Retention policy (documented in docs/legal/data-register.md)
// ---------------------------------------------------------------------------

/** Days each log/notification table is kept. Only these tables are
 * purged by retention; attendance, grades and complaints are NEVER
 * deleted by it (never-hard-delete rule). */
export const RETENTION_DAYS = {
  notifications: 180,
  notificationDeliveries: 180,
  aiRequestLogs: 90,
  auditLogs: 730,
} as const

export type RetentionTable = keyof typeof RETENTION_DAYS

const DAY_MS = 24 * 60 * 60 * 1000

/** Rows created strictly before this instant are purged. */
export function retentionCutoff(table: RetentionTable, now: Date): Date {
  return new Date(now.getTime() - RETENTION_DAYS[table] * DAY_MS)
}
