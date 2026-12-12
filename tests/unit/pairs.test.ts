import { describe, expect, it } from 'vitest'

import { matchesExactPair, pairKey } from '@/lib/pairs'
import { studentSlotWhere } from '@/lib/timetable'

const pairs = [
  { subjectId: 'CSC601', sectionId: 'A' },
  { subjectId: 'CSC602', sectionId: 'B' },
]

describe('exact (subject, section) pair matching', () => {
  it('matches enrolled pairs', () => {
    expect(matchesExactPair(pairs, 'CSC601', 'A')).toBe(true)
    expect(matchesExactPair(pairs, 'CSC602', 'B')).toBe(true)
  })

  it('never matches the cross product', () => {
    expect(matchesExactPair(pairs, 'CSC601', 'B')).toBe(false)
    expect(matchesExactPair(pairs, 'CSC602', 'A')).toBe(false)
  })

  it('pairKey is stable', () => {
    expect(pairKey('CSC601', 'A')).toBe('CSC601:A')
  })
})

describe('studentSlotWhere', () => {
  it('scopes by college, term, published, and exact pairs', () => {
    const where = studentSlotWhere({
      collegeId: 'college-1',
      term: { id: 'term-1' },
      sectionIds: ['A', 'B'],
      enrolmentPairs: pairs,
    })
    expect(where.collegeId).toBe('college-1')
    expect(where.termId).toBe('term-1')
    expect(where.published).toBe(true)
    expect(where.OR).toContainEqual({ subjectId: 'CSC601', sectionId: 'A' })
    expect(where.OR).toContainEqual({ subjectId: 'CSC602', sectionId: 'B' })
    expect(where.OR).not.toContainEqual({ subjectId: 'CSC601', sectionId: 'B' })
    // Subject-less titled slots match on section alone.
    expect(where.OR).toContainEqual({ subjectId: null, sectionId: { in: ['A', 'B'] } })
  })
})
