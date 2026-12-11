import 'server-only'

import type { ComplaintCategory } from '@prisma/client'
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
  // Complaint SLA hours per category (A4): a complaint's slaDueAt is
  // createdAt + these hours. The values are the defaults; A5 adds the
  // admin UI to change them. Per-key defaults mean a settings row
  // that only overrides one category still gets the rest.
  complaintSlaHours: z
    .object({
      HOSTEL: z.number().int().min(1).max(720).default(72),
      ACADEMIC: z.number().int().min(1).max(720).default(48),
      INFRASTRUCTURE: z.number().int().min(1).max(720).default(72),
      MESS: z.number().int().min(1).max(720).default(48),
      OTHER: z.number().int().min(1).max(720).default(72),
    })
    .default({ HOSTEL: 72, ACADEMIC: 48, INFRASTRUCTURE: 72, MESS: 48, OTHER: 72 }),
  // Categories students may file under (A4). A disabled category is
  // rejected at filing with "That category is not open for complaints
  // right now." The enum itself stays fixed (five values); A5 adds the
  // admin UI to toggle these. Defaults to all five.
  complaintCategoriesEnabled: z
    .array(z.enum(['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER']))
    .default(['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER']),
})

export type CollegeSettings = z.infer<typeof collegeSettingsSchema>

/** Late-grace window in milliseconds: the hours after a deadline during
 * which a submission is still on time. One spelling for the
 * hours-to-ms conversion, shared by the server rule (submitAssignment)
 * and the UI predicate (getAssignmentsData) so they cannot drift. */
export function lateGraceMs(settings: CollegeSettings): number {
  return settings.lateGraceHours * 3600000
}

/** SLA hours for one complaint category, from the college settings. */
export function complaintSlaHoursFor(
  settings: CollegeSettings,
  category: ComplaintCategory,
): number {
  return settings.complaintSlaHours[category]
}

/** The SLA due date for a complaint: filed/raised at + the category's
 * SLA hours. ONE spelling, shared by filing (fileComplaint),
 * the staff backfill, the queue display and the overdue check, so
 * they cannot disagree about when a complaint is due. */
export function complaintSlaDueAt(
  raisedAt: Date,
  category: ComplaintCategory,
  settings: CollegeSettings,
): Date {
  return new Date(raisedAt.getTime() + complaintSlaHoursFor(settings, category) * 3600000)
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
