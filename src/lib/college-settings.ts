import 'server-only'

import { z } from 'zod'

import { prisma } from './prisma'

// Per-college configuration, stored in College.settings (untyped Json).
// The schema comment says per-college config typing is Phase 1 work —
// this module is that typing: every read goes through Zod, unknown or
// malformed keys fall back to the defaults, so a bad settings row can
// never break a page. The attendance threshold is NOT here: it lives on
// the College row itself (attendanceThreshold column, default 75).

const holidaySchema = z.object({
  // ISO date, e.g. "2026-05-01".
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Holiday date must be YYYY-MM-DD.'),
  name: z.string().trim().min(1).max(120),
})

const collegeSettingsSchema = z.object({
  // Hours after a deadline during which a submission is still on time.
  // After the grace period the late flag applies (see submitAssignment).
  lateGraceHours: z.number().int().min(0).max(168).default(0),
  // Which profile fields a student may edit themselves. Enrolment data
  // (roll number, department, semester) is never editable by a student.
  studentEditableFields: z.array(z.enum(['phone', 'photo'])).default(['phone']),
  // Dates with no classes (public holidays, college events). Served in
  // the timetable; the .ics export skips these dates.
  holidays: z.array(holidaySchema).default([]),
  // File storage quota for the college, in bytes. The Blob store is a
  // 1 GB free-tier store shared by all colleges; the 500 MB default
  // only leaves headroom while a single college is at the default —
  // two colleges at the default already fill the store. Enforced at
  // upload time (see src/lib/files/quota.ts). A per-college change
  // is a settings edit.
  storageQuotaBytes: z
    .number()
    .int()
    .min(0)
    .default(500 * 1024 * 1024),
  // Attendance edit window (F1): hours after a session's heldAt during
  // which the marking faculty member may edit a record, reason
  // required. After the window, editing is refused.
  attendanceEditWindowHours: z.number().int().min(0).max(720).default(48),
  // Attendance lock (F1): hours after a session's heldAt after which
  // no edit is possible at all — the sheet is read-only and the lock
  // is absolute, with no admin override. Disputes are resolved from
  // the audit log. Keep the lock >= the edit window: when the lock is
  // shorter, it wins (the window check runs after the lock check).
  attendanceLockHours: z.number().int().min(0).max(720).default(168),
})

export type CollegeSettings = z.infer<typeof collegeSettingsSchema>

/** Late-grace window in milliseconds: the hours after a deadline during
 * which a submission is still on time. One spelling for the
 * hours-to-ms conversion, shared by the server rule (submitAssignment)
 * and the UI predicate (getAssignmentsData) so they cannot drift. */
export function lateGraceMs(settings: CollegeSettings): number {
  return settings.lateGraceHours * 3600000
}

export async function getCollegeSettings(collegeId: string): Promise<CollegeSettings> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { settings: true },
  })
  const parsed = collegeSettingsSchema.safeParse(college?.settings ?? {})
  if (parsed.success) return parsed.data
  return collegeSettingsSchema.parse({})
}
