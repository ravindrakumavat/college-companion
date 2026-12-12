import { describe, expect, it } from 'vitest'

import { isLateSubmission, submissionTiming } from '@/lib/submissions'
import { hasAnyRole, isSuperAdminSession, requiresTwoFactorFor } from '@/lib/permissions'
import { aiRemainingToday, collegeAiCap, countsTowardAiCap } from '@/lib/ai/caps'
import { kolkataDayBounds } from '@/lib/ai/companion'

const due = new Date('2026-12-10T23:59:00Z')
const hour = 3600000

describe('late-submission logic', () => {
  it('before the deadline is on time', () => {
    expect(isLateSubmission(new Date(due.getTime() - hour), due, 0)).toBe(false)
  })

  it('exactly at deadline + grace is still on time', () => {
    expect(isLateSubmission(new Date(due.getTime() + 2 * hour), due, 2 * hour)).toBe(false)
  })

  it('after grace: late when allowed, closed when not', () => {
    const now = new Date(due.getTime() + 3 * hour)
    expect(submissionTiming({ now, dueDate: due, graceMs: 2 * hour, allowLate: true })).toBe('late')
    expect(submissionTiming({ now, dueDate: due, graceMs: 2 * hour, allowLate: false })).toBe(
      'closed',
    )
    expect(submissionTiming({ now: due, dueDate: due, graceMs: 0, allowLate: false })).toBe(
      'on-time',
    )
  })
})

describe('permission predicates', () => {
  it('students never require 2FA; staff do until enabled', () => {
    expect(requiresTwoFactorFor(['STUDENT'], false)).toBe(false)
    expect(requiresTwoFactorFor(['FACULTY'], false)).toBe(true)
    expect(requiresTwoFactorFor(['COLLEGE_ADMIN'], true)).toBe(false)
    expect(requiresTwoFactorFor(['STUDENT', 'HOD'], false)).toBe(true)
  })

  it('hasAnyRole gates role lists', () => {
    expect(hasAnyRole(['STUDENT'], ['FACULTY', 'HOD'])).toBe(false)
    expect(hasAnyRole(['HOD'], ['FACULTY', 'HOD'])).toBe(true)
  })

  it('super-admin session needs role + no college + no impersonation', () => {
    expect(
      isSuperAdminSession({ roles: ['SUPER_ADMIN'], collegeId: null, impersonating: false }),
    ).toBe(true)
    expect(
      isSuperAdminSession({ roles: ['SUPER_ADMIN'], collegeId: 'c1', impersonating: false }),
    ).toBe(false)
    expect(
      isSuperAdminSession({ roles: ['SUPER_ADMIN'], collegeId: null, impersonating: true }),
    ).toBe(false)
    expect(
      isSuperAdminSession({ roles: ['COLLEGE_ADMIN'], collegeId: null, impersonating: false }),
    ).toBe(false)
  })
})

describe('AI cap counting', () => {
  it('attempts reaching cap checks/provider count; refusals do not', () => {
    for (const s of ['OK', 'PROVIDER_ERROR', 'QUOTA', 'CAP_USER', 'CAP_COLLEGE'] as const) {
      expect(countsTowardAiCap(s)).toBe(true)
    }
    for (const s of ['NO_KEY', 'KILL_SWITCH', 'UNAVAILABLE'] as const) {
      expect(countsTowardAiCap(s)).toBe(false)
    }
  })

  it('college cap can only be lowered by the plan, never raised past 200', () => {
    expect(collegeAiCap(null)).toBe(200)
    expect(collegeAiCap(100)).toBe(100)
    expect(collegeAiCap(500)).toBe(200)
  })

  it('remaining allowance floors at 0', () => {
    expect(aiRemainingToday(0)).toBe(20)
    expect(aiRemainingToday(20)).toBe(0)
    expect(aiRemainingToday(25)).toBe(0)
  })

  it('Kolkata day bounds are IST midnight to midnight', () => {
    // 2026-12-11T20:00Z is 2026-12-12 01:30 IST.
    const { start, end } = kolkataDayBounds(new Date('2026-12-11T20:00:00Z'))
    expect(start.toISOString()).toBe('2026-12-11T18:30:00.000Z')
    expect(end.getTime() - start.getTime()).toBe(24 * hour)
  })
})
