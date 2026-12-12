// Attendance maths — pure functions, no database. Every percentage on
// the dashboard, attendance and profile pages comes from here, so the
// definition is stated once:
//
// - A session counts as ATTENDED when its status is PRESENT or LATE.
// - EXCUSED is excluded from both sides: an approved absence counts
//   neither for nor against the student.
// - Total = all non-deleted records for the student (in the scope the
//   caller passes in, e.g. one subject or the whole active term).
// - At-risk = subject percentage strictly below the college threshold.
// - The streak ignores EXCUSED the same way: an excused-only day
//   counts as attended, so an approved absence never breaks a streak.

export type AttendanceStatusValue = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'

function isAttended(status: AttendanceStatusValue): boolean {
  return status === 'PRESENT' || status === 'LATE'
}

/** Whole-number percentage; 0 when there are no (counted) sessions. */
export function pct(attended: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((attended / total) * 100)
}

export type AttendanceCounts = { attended: number; total: number }

export function countAttendance(statuses: AttendanceStatusValue[]): AttendanceCounts {
  let attended = 0
  let total = 0
  for (const s of statuses) {
    if (s === 'EXCUSED') continue
    total += 1
    if (isAttended(s)) attended += 1
  }
  return { attended, total }
}

/** At-risk = counted sessions exist and the percentage is strictly
 * below the college threshold (exactly at threshold is safe). */
export function isAtRisk(attended: number, total: number, threshold: number): boolean {
  return total > 0 && pct(attended, total) < threshold
}

/** Consecutive lectures the student must attend to reach the threshold. */
export function lecturesToRecover(attended: number, total: number, threshold: number): number {
  if (total <= 0) return 0
  if (pct(attended, total) >= threshold) return 0
  const needed = (threshold * total) / 100 - attended
  const perLecture = 1 - threshold / 100
  if (perLecture <= 0) return 0
  return Math.max(0, Math.ceil(needed / perLecture))
}

export type SessionPoint = { heldAt: Date; status: AttendanceStatusValue }

/**
 * Cumulative attendance % at the end of each fortnight of the term,
 * for sparklines. Fortnight 1 starts at the term start; a fortnight
 * with no sessions carries the previous value, so the series never
 * has gaps.
 */
export function fortnightlySeries(
  sessions: SessionPoint[],
  termStart: Date,
  fortnights = 12,
): number[] {
  const sorted = sessions.slice().sort((a, b) => +a.heldAt - +b.heldAt)
  const out: number[] = []
  let last = 0
  for (let i = 0; i < fortnights; i++) {
    const end = new Date(termStart)
    end.setDate(end.getDate() + (i + 1) * 14)
    const within = sorted.filter((s) => s.heldAt < end)
    if (within.length > 0) {
      const { attended, total } = countAttendance(within.map((s) => s.status))
      last = pct(attended, total)
    }
    out.push(last)
  }
  return out
}

/**
 * Weekly attendance % (one point per ISO week, Monday-start), oldest
 * first, for the dashboard performance chart. Weeks with no sessions
 * are skipped — the chart only shows weeks the student actually had
 * classes.
 */
export function weeklySeries(sessions: SessionPoint[]): { label: string; attendance: number }[] {
  const byWeek = new Map<string, { start: Date; statuses: AttendanceStatusValue[] }>()
  for (const s of sessions) {
    const d = new Date(s.heldAt)
    const day = (d.getDay() + 6) % 7 // Monday = 0
    const monday = new Date(d)
    monday.setDate(d.getDate() - day)
    monday.setHours(0, 0, 0, 0)
    const key = monday.toISOString().slice(0, 10)
    const bucket = byWeek.get(key) ?? { start: monday, statuses: [] }
    bucket.statuses.push(s.status)
    byWeek.set(key, bucket)
  }
  return [...byWeek.values()]
    .sort((a, b) => +a.start - +b.start)
    .map((w) => {
      const { attended, total } = countAttendance(w.statuses)
      return {
        label: w.start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        attendance: pct(attended, total),
      }
    })
}

/**
 * Streak in days: consecutive calendar days (counting back from the
 * most recent session) on which every session was attended. "As of the
 * last class" — the term may have ended, so the streak is measured
 * from the latest session, not from today. EXCUSED sessions are
 * ignored: a day counts when every non-excused session was attended,
 * and an excused-only day counts as attended — an approved absence
 * never breaks a streak.
 */
export function streakDays(sessions: SessionPoint[]): number {
  const byDay = new Map<string, boolean>()
  for (const s of sessions) {
    const key = s.heldAt.toISOString().slice(0, 10)
    if (s.status === 'EXCUSED') {
      // Never overwrite a day already marked bad by a real session.
      if (!byDay.has(key)) byDay.set(key, true)
      continue
    }
    const ok = byDay.get(key) ?? true
    byDay.set(key, ok && isAttended(s.status))
  }
  const days = [...byDay.keys()].sort().reverse()
  let streak = 0
  let prev: Date | null = null
  for (const key of days) {
    const d = new Date(`${key}T00:00:00`)
    if (prev !== null) {
      const gap = Math.round((+prev - +d) / 86400000)
      if (gap !== 1) break
    }
    if (!byDay.get(key)) break
    streak += 1
    prev = d
  }
  return streak
}
