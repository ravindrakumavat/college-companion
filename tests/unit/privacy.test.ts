import { describe, expect, it } from 'vitest'

import {
  anonymisedUserFields,
  buildExportDocument,
  exportAllowed,
  isAnonymisedEmail,
  retentionCutoff,
  RETENTION_DAYS,
} from '@/lib/privacy'

describe('anonymisedUserFields', () => {
  const now = new Date('2026-12-12T10:00:00Z')
  const fields = anonymisedUserFields('user123', now)

  it('replaces identity with a unique tombstone', () => {
    expect(fields.name).toBe('Deleted user')
    expect(fields.email).toBe('deleted-user123@deleted.invalid')
    expect(isAnonymisedEmail(fields.email)).toBe(true)
    expect(isAnonymisedEmail('riya.kapoor@vesit.edu.in')).toBe(false)
  })

  it('clears contact/profile/credential fields and deactivates', () => {
    expect(fields.rollNumber).toBeNull()
    expect(fields.phone).toBeNull()
    expect(fields.address).toBeNull()
    expect(fields.avatarUrl).toBeNull()
    expect(fields.passwordHash).toBeNull()
    expect(fields.notificationPrefs).toEqual({})
    expect(fields.twoFactorEnabled).toBe(false)
    expect(fields.isActive).toBe(false)
    expect(fields.deletedAt).toEqual(now)
  })

  it('tombstones differ per user so unique constraints hold', () => {
    expect(anonymisedUserFields('a', now).email).not.toBe(anonymisedUserFields('b', now).email)
  })
})

describe('buildExportDocument', () => {
  it('assembles the versioned shape with ISO timestamp', () => {
    const doc = buildExportDocument({
      exportedAt: new Date('2026-12-12T10:00:00Z'),
      profile: { name: 'Riya' },
      roles: ['STUDENT'],
      enrolments: [],
      attendance: [{ status: 'PRESENT' }],
      grades: [],
      submissions: [],
      complaints: [],
      notificationPrefs: {},
      dataRequests: [],
    })
    expect(doc.format).toBe('college-companion-export/v1')
    expect(doc.exportedAt).toBe('2026-12-12T10:00:00.000Z')
    expect(doc.profile).toEqual({ name: 'Riya' })
    expect(doc.attendance).toHaveLength(1)
    expect(doc.notes.join(' ')).toContain('released grades only')
  })
})

describe('exportAllowed', () => {
  const now = new Date('2026-12-12T10:00:00Z')
  it('allows the first export', () => {
    expect(exportAllowed(null, now)).toBe(true)
  })
  it('blocks a second export within 24h', () => {
    expect(exportAllowed(new Date('2026-12-12T09:00:00Z'), now)).toBe(false)
    expect(exportAllowed(new Date('2026-12-11T10:00:01Z'), now)).toBe(false)
  })
  it('allows again at exactly 24h', () => {
    expect(exportAllowed(new Date('2026-12-11T10:00:00Z'), now)).toBe(true)
  })
})

describe('retentionCutoff', () => {
  const now = new Date('2026-12-12T00:00:00Z')
  it('matches the documented periods', () => {
    expect(RETENTION_DAYS).toEqual({
      notifications: 180,
      notificationDeliveries: 180,
      aiRequestLogs: 90,
      auditLogs: 730,
    })
  })
  it('computes day-accurate cutoffs', () => {
    expect(retentionCutoff('aiRequestLogs', now).toISOString()).toBe('2026-09-13T00:00:00.000Z')
    expect(retentionCutoff('notifications', now).toISOString()).toBe('2026-06-15T00:00:00.000Z')
    expect(retentionCutoff('auditLogs', now).toISOString()).toBe('2024-12-12T00:00:00.000Z')
  })
})
