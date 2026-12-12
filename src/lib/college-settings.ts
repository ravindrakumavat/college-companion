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
  // Max resubmissions per assignment submission (A5). 0 = unlimited
  // while the assignment's resubmissionAllowed flag is on; the flag
  // still governs whether resubmission is allowed at all. The value
  // is stored here so the policy is a setting, not a code change —
  // the resubmit flow itself does not enforce a cap in this slice
  // (the spec defines the key; no Phase 2 slice wires it into
  // submitAssignment).
  resubmissionMaxCount: z.number().int().min(0).default(0),
  // Notification defaults (A5): which in-app notification events the
  // college generates. The `events` map is checked by notify() /
  // notifyCollegeAdmins() before a row is created (see
  // src/lib/notifications.ts) — a switched-off event generates
  // nothing. Quiet hours and digest are stored now and take effect
  // when email / push delivery lands in Phase 3; they change nothing
  // in-app in Phase 2. Quiet hours default to null (no quiet hours).
  notificationDefaults: z
    .object({
      events: z
        .object({
          assignmentPosted: z.boolean().default(true),
          gradeReleased: z.boolean().default(true),
          complaintUpdated: z.boolean().default(true),
          announcement: z.boolean().default(true),
          attendanceAtRisk: z.boolean().default(true),
        })
        .default({
          assignmentPosted: true,
          gradeReleased: true,
          complaintUpdated: true,
          announcement: true,
          attendanceAtRisk: true,
        }),
      quietHours: z
        .object({
          start: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quiet hours must be HH:MM.'),
          end: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Quiet hours must be HH:MM.'),
        })
        .nullable()
        .default(null),
      digest: z.boolean().default(false),
    })
    .default({
      events: {
        assignmentPosted: true,
        gradeReleased: true,
        complaintUpdated: true,
        announcement: true,
        attendanceAtRisk: true,
      },
      quietHours: null,
      digest: false,
    }),
  // Terms acceptance (Phase 5, E2): ISO timestamp + accepting admin's
  // user id, written by the setup checklist action. Null until a
  // college admin accepts; settings saves merge raw JSON key-by-key,
  // so this survives unrelated settings edits.
  termsAcceptedAt: z.string().nullable().default(null),
  termsAcceptedBy: z.string().nullable().default(null),
  // White-labelling (Phase 5, E3). Product name / support email /
  // hide-powered-by / email-from live here (settings JSON, no
  // migration); college name, logo and accent colour stay on the
  // College columns (A5). emailDomainVerified is platform-set only:
  // the admin settings action never writes it from form input, and
  // changing emailFrom resets it to false. Per-key defaults so a
  // partial branding object still parses.
  branding: z
    .object({
      productName: z.string().trim().min(1).max(60).nullable().default(null).catch(null),
      supportEmail: z.string().trim().email().max(120).nullable().default(null).catch(null),
      hidePoweredBy: z.boolean().default(false).catch(false),
      emailFrom: z.string().trim().min(3).max(120).nullable().default(null).catch(null),
      emailDomainVerified: z.boolean().default(false).catch(false),
    })
    .default({
      productName: null,
      supportEmail: null,
      hidePoweredBy: false,
      emailFrom: null,
      emailDomainVerified: false,
    }),
})

export type CollegeSettings = z.infer<typeof collegeSettingsSchema>

/** The notification events a college can switch off in
 * /admin/settings (A5). F3's announcement posts pass `announcement`,
 * and `attendanceAtRisk` has no call site in Phase 2 (no at-risk
 * notifications are generated); both keys exist in the defaults so
 * the panel is complete and later call sites need no schema change. */
export const NOTIFICATION_EVENT_KEYS = [
  'assignmentPosted',
  'gradeReleased',
  'complaintUpdated',
  'announcement',
  'attendanceAtRisk',
] as const

export type NotificationEventKey = (typeof NOTIFICATION_EVENT_KEYS)[number]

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

/** Parse stored settings JSON; anything malformed → all defaults. */
export function parseCollegeSettings(raw: unknown): CollegeSettings {
  const parsed = collegeSettingsSchema.safeParse(raw ?? {})
  if (parsed.success) return parsed.data
  return collegeSettingsSchema.parse({})
}

export async function getCollegeSettings(collegeId: string): Promise<CollegeSettings> {
  const college = await prisma.college.findUnique({
    where: { id: collegeId },
    select: { settings: true },
  })
  return parseCollegeSettings(college?.settings)
}
