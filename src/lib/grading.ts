// GPA and rank, computed live from RELEASED grades only — unreleased
// grades are invisible to students, so they never count. No GPA or rank
// is stored anywhere; every number on the dashboard and profile is
// derived from Grade rows at request time.
//
// Judgement call (no scale is defined anywhere in the repo): the demo
// college is a Mumbai University college (VESIT), so letters map to
// points on Mumbai University's 10-point scale: O=10, A=9, B=8, C=7,
// D=6, E=5, P=4, F=0. Marks, when present, beat the letter:
// (marks / totalMarks) * 10. Grades with neither marks nor a known
// letter are skipped, never guessed.

export type GradeInput = {
  gradeLetter: string | null
  marks: number | null
  totalMarks: number | null
  credits: number | null
}

const LETTER_POINTS: Record<string, number> = {
  O: 10,
  'A+': 9,
  A: 9,
  B: 8,
  C: 7,
  D: 6,
  E: 5,
  P: 4,
  F: 0,
}

/** Grade points (0–10) for one released grade, or null when it cannot be scored. */
export function gradePoints(grade: GradeInput): number | null {
  if (grade.marks !== null && grade.totalMarks !== null && grade.totalMarks > 0) {
    return (grade.marks / grade.totalMarks) * 10
  }
  if (grade.gradeLetter) {
    return LETTER_POINTS[grade.gradeLetter.toUpperCase()] ?? null
  }
  return null
}

/**
 * Credit-weighted GPA over released grades. Returns null when the
 * student has no scored released grade yet — callers render "—".
 */
export function computeGpa(grades: GradeInput[]): number | null {
  let weighted = 0
  let credits = 0
  for (const g of grades) {
    const points = gradePoints(g)
    if (points === null) continue
    const weight = g.credits ?? 1
    weighted += points * weight
    credits += weight
  }
  if (credits === 0) return null
  return weighted / credits
}
