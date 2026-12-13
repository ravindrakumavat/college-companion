import { describe, expect, it } from 'vitest'

import {
  groupFeatureRequests,
  groupStatus,
  normaliseFeatureTitle,
  type FeatureRequestItem,
} from '@/lib/feature-requests'
import {
  attendanceAdoption,
  complaintResolutionHours,
  istDateRange,
  median,
  requestsPer100Users,
  schemaDayOfWeek,
  weeklyActiveStudents,
} from '@/lib/pilot-metrics'

function item(partial: Partial<FeatureRequestItem>): FeatureRequestItem {
  return {
    id: Math.random().toString(36).slice(2),
    title: 'Bulk SMS alerts',
    description: null,
    collegeId: 'c1',
    collegeName: 'Alpha College',
    requestedBy: 'Admin A',
    status: 'NEW',
    createdAt: '2026-12-01T10:00:00.000Z',
    ...partial,
  }
}

describe('feature request grouping', () => {
  it('normalises case, spacing and trailing punctuation', () => {
    expect(normaliseFeatureTitle('  Bulk   SMS alerts. ')).toBe('bulk sms alerts')
    expect(normaliseFeatureTitle('Bulk SMS alerts')).toBe('bulk sms alerts')
  })

  it('groups by normalised title and counts distinct colleges', () => {
    const groups = groupFeatureRequests([
      item({ collegeId: 'c1', collegeName: 'Alpha' }),
      item({ collegeId: 'c2', collegeName: 'Beta', title: 'bulk sms alerts!' }),
      item({ collegeId: 'c1', collegeName: 'Alpha', title: 'Bulk SMS alerts' }),
      item({ title: 'Hostel module', collegeId: 'c1', collegeName: 'Alpha' }),
      item({ title: 'Hostel module', collegeId: null, collegeName: null }),
    ])
    expect(groups).toHaveLength(2)
    // Most-requested first.
    expect(groups[0].collegeCount).toBe(2)
    expect(groups[0].requests).toHaveLength(3)
    expect(groups[0].collegeNames.sort()).toEqual(['Alpha', 'Beta'])
    // College-less platform rows do not inflate the count.
    expect(groups[1].collegeCount).toBe(1)
  })

  it('group status is the least-advanced request status', () => {
    const [group] = groupFeatureRequests([item({ status: 'BUILT' }), item({ status: 'PLANNED' })])
    expect(groupStatus(group)).toBe('PLANNED')
  })
})

describe('attendance adoption', () => {
  // 2026-12-07 is a Monday; window Mon 7 Dec – Sat 12 Dec 2026.
  const from = new Date('2026-12-07T00:00:00+05:30')
  const to = new Date('2026-12-12T23:59:59+05:30')
  const slots = [
    { subjectId: 's1', sectionId: 'secA', dayOfWeek: 0, published: true }, // Mon
    { subjectId: 's1', sectionId: 'secA', dayOfWeek: 2, published: true }, // Wed
    { subjectId: 's2', sectionId: 'secA', dayOfWeek: 0, published: true }, // Mon
    { subjectId: 's3', sectionId: 'secA', dayOfWeek: 0, published: false }, // unpublished
    { subjectId: null, sectionId: 'secA', dayOfWeek: 0, published: true }, // non-subject
  ]

  it('counts matched scheduled occurrences only', () => {
    const result = attendanceAdoption({
      slots,
      sessions: [
        { subjectId: 's1', sectionId: 'secA', heldAt: new Date('2026-12-07T09:00:00+05:30') },
        // Extra session with no timetable slot: must not inflate.
        { subjectId: 's9', sectionId: 'secA', heldAt: new Date('2026-12-07T11:00:00+05:30') },
        // Wrong section: no match.
        { subjectId: 's2', sectionId: 'secB', heldAt: new Date('2026-12-07T09:00:00+05:30') },
      ],
      from,
      to,
      holidays: [],
    })
    expect(result.scheduled).toBe(3)
    expect(result.marked).toBe(1)
    expect(result.percent).toBe(33.3)
  })

  it('excludes holidays from the denominator', () => {
    const result = attendanceAdoption({
      slots,
      sessions: [],
      from,
      to,
      holidays: ['2026-12-07'],
    })
    expect(result.scheduled).toBe(1) // only Wednesday remains
    expect(result.percent).toBe(0)
  })

  it('returns null percent when nothing is scheduled', () => {
    const result = attendanceAdoption({ slots: [], sessions: [], from, to, holidays: [] })
    expect(result).toEqual({ scheduled: 0, marked: 0, percent: null })
  })

  it('IST date helpers', () => {
    expect(schemaDayOfWeek('2026-12-07')).toBe(0) // Monday
    expect(schemaDayOfWeek('2026-12-13')).toBe(-1) // Sunday
    expect(istDateRange(from, new Date('2026-12-09T12:00:00+05:30'))).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
    ])
  })
})

describe('weekly active students', () => {
  it('unions signals and ignores non-students', () => {
    const result = weeklyActiveStudents({
      studentIds: ['a', 'b', 'c', 'd'],
      activityUserIds: [['a', 'b'], ['b'], ['faculty-1'], ['c']],
    })
    expect(result).toEqual({ active: 3, total: 4, percent: 75 })
  })

  it('null percent with no students', () => {
    expect(weeklyActiveStudents({ studentIds: [], activityUserIds: [[]] }).percent).toBeNull()
  })
})

describe('complaint resolution', () => {
  it('median hours to first resolution, fallback to updatedAt', () => {
    const base = new Date('2026-12-01T00:00:00Z')
    const result = complaintResolutionHours({
      complaints: [
        { id: '1', createdAt: base, status: 'RESOLVED', updatedAt: base },
        {
          id: '2',
          createdAt: base,
          status: 'CLOSED',
          updatedAt: new Date(base.getTime() + 48 * 3_600_000),
        },
        { id: '3', createdAt: base, status: 'OPEN', updatedAt: base },
      ],
      resolvedAtByComplaintId: { '1': new Date(base.getTime() + 24 * 3_600_000) },
    })
    expect(result.resolvedCount).toBe(2)
    expect(result.medianHours).toBe(36)
  })

  it('median helper', () => {
    expect(median([])).toBeNull()
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 4])).toBe(2.5)
  })
})

describe('requests per 100 users', () => {
  it('computes and guards zero users', () => {
    expect(requestsPer100Users({ requestCount: 5, activeUsers: 250 })).toBe(2)
    expect(requestsPer100Users({ requestCount: 5, activeUsers: 0 })).toBeNull()
  })
})
