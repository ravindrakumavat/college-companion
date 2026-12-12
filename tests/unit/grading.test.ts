import { describe, expect, it } from 'vitest'

import { computeGpa, type GradeInput } from '@/lib/grading'

const grade = (partial: Partial<GradeInput>): GradeInput => ({
  gradeLetter: null,
  marks: null,
  totalMarks: null,
  credits: null,
  ...partial,
})

describe('computeGpa (Mumbai 10-point, released grades only by caller)', () => {
  it('maps letters on the 10-point scale', () => {
    expect(computeGpa([grade({ gradeLetter: 'O' })])).toBe(10)
    expect(computeGpa([grade({ gradeLetter: 'A' })])).toBe(9)
    expect(computeGpa([grade({ gradeLetter: 'F' })])).toBe(0)
  })

  it('marks beat the letter: (marks/total) * 10', () => {
    expect(computeGpa([grade({ gradeLetter: 'O', marks: 40, totalMarks: 100 })])).toBe(4)
  })

  it('is credit-weighted', () => {
    const gpa = computeGpa([
      grade({ gradeLetter: 'O', credits: 4 }),
      grade({ gradeLetter: 'C', credits: 1 }),
    ])
    expect(gpa).toBeCloseTo((10 * 4 + 7) / 5)
  })

  it('skips unscorable grades instead of guessing', () => {
    expect(computeGpa([grade({ gradeLetter: 'Z' }), grade({})])).toBeNull()
    expect(computeGpa([])).toBeNull()
  })

  it('a failed subject still counts (F = 0, not skipped)', () => {
    expect(computeGpa([grade({ gradeLetter: 'O' }), grade({ gradeLetter: 'F' })])).toBe(5)
  })
})
