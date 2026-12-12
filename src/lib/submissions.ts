// Submission deadline rule (Phase 1/2), pure so the server action
// and the UI predicate share one spelling: within the college's
// late-grace window a submission is still on time; after it, the
// late flag applies only when the assignment allows late work.

export type SubmissionTiming = 'on-time' | 'late' | 'closed'

export function isLateSubmission(now: Date, dueDate: Date, graceMs: number): boolean {
  return now.getTime() > dueDate.getTime() + graceMs
}

export function submissionTiming(input: {
  now: Date
  dueDate: Date
  graceMs: number
  allowLate: boolean
}): SubmissionTiming {
  if (!isLateSubmission(input.now, input.dueDate, input.graceMs)) return 'on-time'
  return input.allowLate ? 'late' : 'closed'
}
