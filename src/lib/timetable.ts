import type { Prisma } from '@prisma/client'

// Shared timetable helpers (Phase 2, A3). ONE place for the rules
// every timetable reader shares, so the student page, the faculty
// dashboard and the .ics export cannot drift apart:
//
// - a slot is visible to a student only when it is published AND it
//   belongs to one of their exact (subject, section) enrolment pairs
//   (a titled, subject-less slot matches on its section alone);
// - two slots conflict only when their times strictly overlap —
//   back-to-back slots (end == start) are not conflicts.
//
// Pure functions only (no prisma import, no database reads): the
// where-builders return Prisma inputs, so both student-data.ts and
// faculty-data.ts can use them without a circular import.

export const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const WEEKDAY_LONG = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

/** "09:30" → 570. Times are wall-clock strings, validated HH:MM. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/** Strict overlap: a slot ending at 10:00 and one starting at 10:00
 * do not conflict. */
export function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return timeToMinutes(aStart) < timeToMinutes(bEnd) && timeToMinutes(bStart) < timeToMinutes(aEnd)
}

/** Slots a student may see: published, in the active term, and in one
 * of their exact enrolment pairs. The cross product of the subject and
 * section id sets would show another section's class (a student in
 * (CSC601, A) + (CSC602, B) must not see CSC601/B) — the same class
 * of bug F2 fixed for assignments and F3 fixed for notes. */
export function studentSlotWhere(scope: {
  collegeId: string
  term: { id: string }
  sectionIds: string[]
  enrolmentPairs: { subjectId: string; sectionId: string }[]
}): Prisma.TimetableSlotWhereInput {
  return {
    collegeId: scope.collegeId,
    termId: scope.term.id,
    published: true,
    OR: [
      // Titled, subject-less slots (e.g. "Mentoring Hour") belong to
      // a section, not a subject — any student of that section sees
      // them.
      { subjectId: null, sectionId: { in: scope.sectionIds } },
      ...scope.enrolmentPairs.map((p) => ({ subjectId: p.subjectId, sectionId: p.sectionId })),
    ],
  }
}

/** Published slots for one college + term, before any viewer scoping.
 * Faculty reads that must hide cancelled lectures (marking list,
 * lectures-to-mark badge) spread this and add their own assignment
 * pairs on top. Do NOT use it for the faculty dashboard — faculty
 * see their own unpublished slots there, marked as unpublished. */
export function publishedSlotWhere(
  collegeId: string,
  termId: string,
): Prisma.TimetableSlotWhereInput {
  return { collegeId, termId, published: true }
}
