import { describe, expect, it } from 'vitest'

import {
  countAttendance,
  fortnightlySeries,
  isAtRisk,
  lecturesToRecover,
  pct,
  streakDays,
} from '@/lib/attendance'

describe('countAttendance / pct', () => {
  it('counts PRESENT and LATE as attended', () => {
    expect(countAttendance(['PRESENT', 'LATE', 'ABSENT'])).toEqual({ attended: 2, total: 3 })
  })

  it('excludes EXCUSED from both sides', () => {
    expect(countAttendance(['PRESENT', 'EXCUSED', 'EXCUSED'])).toEqual({ attended: 1, total: 1 })
    expect(countAttendance(['EXCUSED'])).toEqual({ attended: 0, total: 0 })
  })

  it('pct rounds and is 0 with no counted sessions', () => {
    expect(pct(209, 209)).toBe(100)
    expect(pct(2, 3)).toBe(67)
    expect(pct(0, 0)).toBe(0)
  })
})

describe('isAtRisk (strictly below threshold)', () => {
  it('exactly at threshold is safe', () => {
    expect(isAtRisk(75, 100, 75)).toBe(false)
    expect(isAtRisk(3, 4, 75)).toBe(false)
  })

  it('below threshold is at risk', () => {
    expect(isAtRisk(74, 100, 75)).toBe(true)
    expect(isAtRisk(0, 10, 75)).toBe(true)
  })

  it('no counted sessions is never at risk', () => {
    expect(isAtRisk(0, 0, 75)).toBe(false)
  })

  it('EXCUSED sessions cannot push a student into at-risk', () => {
    const { attended, total } = countAttendance(['PRESENT', 'PRESENT', 'PRESENT', 'EXCUSED'])
    expect(isAtRisk(attended, total, 75)).toBe(false)
  })
})

describe('lecturesToRecover', () => {
  it('is 0 at or above threshold', () => {
    expect(lecturesToRecover(80, 100, 75)).toBe(0)
    expect(lecturesToRecover(0, 0, 75)).toBe(0)
  })

  it('computes consecutive lectures needed', () => {
    // 60/100 = 60%; attending x more: (60+x)/(100+x) >= 75% at x=60.
    expect(lecturesToRecover(60, 100, 75)).toBe(60)
  })
})

describe('streakDays', () => {
  const day = (d: string, status: 'PRESENT' | 'ABSENT' | 'EXCUSED') => ({
    heldAt: new Date(`${d}T09:00:00Z`),
    status,
  })

  it('counts consecutive attended days back from the last session', () => {
    expect(
      streakDays([
        day('2026-12-07', 'PRESENT'),
        day('2026-12-08', 'PRESENT'),
        day('2026-12-09', 'PRESENT'),
      ]),
    ).toBe(3)
  })

  it('an excused-only day does not break the streak', () => {
    expect(
      streakDays([
        day('2026-12-07', 'PRESENT'),
        day('2026-12-08', 'EXCUSED'),
        day('2026-12-09', 'PRESENT'),
      ]),
    ).toBe(3)
  })

  it('an absence breaks the streak', () => {
    expect(
      streakDays([
        day('2026-12-07', 'PRESENT'),
        day('2026-12-08', 'ABSENT'),
        day('2026-12-09', 'PRESENT'),
      ]),
    ).toBe(1)
  })
})

describe('fortnightlySeries', () => {
  it('carries the last value across empty fortnights', () => {
    const start = new Date('2026-01-05T00:00:00Z')
    const series = fortnightlySeries(
      [{ heldAt: new Date('2026-01-06T09:00:00Z'), status: 'PRESENT' }],
      start,
      3,
    )
    expect(series).toEqual([100, 100, 100])
  })
})
