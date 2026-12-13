// Pilot metrics (Phase 6, F2). Pure calculations over rows the data
// layer fetches — honest denominators, no invented numbers. Every
// metric returns null (rendered as "not enough data yet") rather
// than a misleading 0 when its denominator is empty.
//
// Definitions (also shown in the UI and docs/pilot/):
// - Attendance-marking adoption (last 30 days): scheduled lecture
//   occurrences from published timetable slots (subject slots only,
//   college holidays excluded, Mon–Sat) that have a matching
//   attendance session (same subject + section + calendar date),
//   divided by all scheduled occurrences in the window. Extra
//   sessions with no timetable slot do not inflate the numerator.
// - Weekly active students: distinct students with at least one
//   real activity signal in the last 7 days — assignment
//   submission, complaint filed, AI companion request, or a
//   notification read. Reading alone is the weakest signal; it is
//   included because for many students it is the daily habit.
// - Complaint resolution: median hours from filed to first
//   RESOLVED history entry (fallback: updatedAt for complaints
//   already RESOLVED/CLOSED without that history row).
// - Requests per 100 users: feature requests logged in the last
//   30 days per 100 active users. This is a proxy until a real
//   support-ticket system exists — labelled as such everywhere.

export type AdoptionSlot = {
  subjectId: string | null
  sectionId: string
  /** 0 = Monday ... 5 = Saturday (schema convention). */
  dayOfWeek: number
  published: boolean
}

export type AdoptionSession = {
  subjectId: string
  sectionId: string
  heldAt: Date
}

export type AdoptionResult = {
  scheduled: number
  marked: number
  /** 0–100, one decimal; null when nothing was scheduled. */
  percent: number | null
}

function dateKey(d: Date): string {
  // Calendar date in Asia/Kolkata — colleges mark attendance on IST
  // days, and heldAt is stored in UTC.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d)
}

/** IST calendar dates in [from, to], oldest first, as YYYY-MM-DD. */
export function istDateRange(from: Date, to: Date): string[] {
  const out: string[] = []
  const cursor = new Date(`${dateKey(from)}T00:00:00Z`)
  const end = new Date(`${dateKey(to)}T00:00:00Z`)
  while (cursor <= end) {
    out.push(cursor.toISOString().slice(0, 10))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }
  return out
}

/** Schema dayOfWeek (0=Mon..5=Sat) for a YYYY-MM-DD date; -1 Sunday. */
export function schemaDayOfWeek(yyyyMmDd: string): number {
  const jsDay = new Date(`${yyyyMmDd}T00:00:00Z`).getUTCDay() // 0=Sun
  return jsDay === 0 ? -1 : jsDay - 1
}

export function attendanceAdoption(input: {
  slots: AdoptionSlot[]
  sessions: AdoptionSession[]
  from: Date
  to: Date
  /** Holiday dates YYYY-MM-DD (college settings). */
  holidays: string[]
}): AdoptionResult {
  const holidaySet = new Set(input.holidays)
  const markedKeys = new Set(
    input.sessions.map((s) => `${s.subjectId}|${s.sectionId}|${dateKey(s.heldAt)}`),
  )
  let scheduled = 0
  let marked = 0
  for (const date of istDateRange(input.from, input.to)) {
    if (holidaySet.has(date)) continue
    const dow = schemaDayOfWeek(date)
    if (dow < 0) continue
    for (const slot of input.slots) {
      if (!slot.published || !slot.subjectId || slot.dayOfWeek !== dow) continue
      scheduled += 1
      if (markedKeys.has(`${slot.subjectId}|${slot.sectionId}|${date}`)) marked += 1
    }
  }
  return {
    scheduled,
    marked,
    percent: scheduled === 0 ? null : Math.round((marked / scheduled) * 1000) / 10,
  }
}

export function weeklyActiveStudents(input: {
  studentIds: string[]
  /** Activity user-id lists, one per signal, already window-filtered. */
  activityUserIds: string[][]
}): { active: number; total: number; percent: number | null } {
  const students = new Set(input.studentIds)
  const active = new Set<string>()
  for (const list of input.activityUserIds) {
    for (const id of list) if (students.has(id)) active.add(id)
  }
  return {
    active: active.size,
    total: students.size,
    percent: students.size === 0 ? null : Math.round((active.size / students.size) * 1000) / 10,
  }
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

export function complaintResolutionHours(input: {
  complaints: { id: string; createdAt: Date; status: string; updatedAt: Date }[]
  /** First RESOLVED history timestamp per complaint id. */
  resolvedAtByComplaintId: Record<string, Date>
}): { resolvedCount: number; medianHours: number | null } {
  const hours: number[] = []
  for (const c of input.complaints) {
    if (c.status !== 'RESOLVED' && c.status !== 'CLOSED') continue
    const resolvedAt = input.resolvedAtByComplaintId[c.id] ?? c.updatedAt
    const diff = (resolvedAt.getTime() - c.createdAt.getTime()) / 3_600_000
    if (diff >= 0) hours.push(diff)
  }
  const med = median(hours)
  return {
    resolvedCount: hours.length,
    medianHours: med === null ? null : Math.round(med * 10) / 10,
  }
}

export function requestsPer100Users(input: {
  requestCount: number
  activeUsers: number
}): number | null {
  if (input.activeUsers <= 0) return null
  return Math.round((input.requestCount / input.activeUsers) * 100 * 10) / 10
}
