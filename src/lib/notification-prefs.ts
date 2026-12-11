import { z } from 'zod'

// Per-user notification preferences (Phase 3, C2 email + C3 push),
// stored merged in User.notificationPrefs JSON alongside the calendar
// feed nonce (C4). Shape:
//   push          — web-push master switch (C3 honours it)
//   pushEvents    — per-event push toggles for the five A5 events
//   dailySummary  — digest opt-in: email arrives as one daily digest
//                   instead of immediately (Phase 1 field, C2 gives
//                   it real behaviour)
//   email         — per-event email toggles for the five A5 events
// Defaults: email ON for every event (assignment posted, grade
// released, complaint updates, announcements, attendance at-risk) —
// these are the important ones; a user who wants less turns them off
// in Settings. Push is intrusive (it buzzes a phone), so its
// defaults are conservative: ON only where immediacy matters
// (complaint updates, announcements), OFF for assignment posted,
// grade released and attendance at-risk — those still arrive in-app
// and by email. Malformed/absent JSON falls back to defaults, so a
// bad prefs row can never break dispatch.

export const EMAIL_EVENT_KEYS = [
  'assignmentPosted',
  'gradeReleased',
  'complaintUpdated',
  'announcement',
  'attendanceAtRisk',
] as const

export type EmailEventKey = (typeof EMAIL_EVENT_KEYS)[number]

export const EMAIL_EVENT_LABELS: Record<EmailEventKey, { title: string; description: string }> = {
  assignmentPosted: {
    title: 'Assignment posted',
    description: 'New assignments and deadline reminders.',
  },
  gradeReleased: {
    title: 'Grade released',
    description: 'When a teacher releases your grade.',
  },
  complaintUpdated: {
    title: 'Complaint updates',
    description: 'Replies and status changes on complaints.',
  },
  announcement: {
    title: 'Announcements',
    description: 'Class, department and college announcements.',
  },
  attendanceAtRisk: {
    title: 'Attendance at risk',
    description: 'When a subject drops below the college threshold.',
  },
}

const emailPrefsSchema = z.object({
  assignmentPosted: z.boolean().default(true),
  gradeReleased: z.boolean().default(true),
  complaintUpdated: z.boolean().default(true),
  announcement: z.boolean().default(true),
  attendanceAtRisk: z.boolean().default(true),
})

export const PUSH_EVENT_DEFAULTS: Record<EmailEventKey, boolean> = {
  assignmentPosted: false,
  gradeReleased: false,
  complaintUpdated: true,
  announcement: true,
  attendanceAtRisk: false,
}

const pushPrefsSchema = z.object({
  assignmentPosted: z.boolean().default(PUSH_EVENT_DEFAULTS.assignmentPosted),
  gradeReleased: z.boolean().default(PUSH_EVENT_DEFAULTS.gradeReleased),
  complaintUpdated: z.boolean().default(PUSH_EVENT_DEFAULTS.complaintUpdated),
  announcement: z.boolean().default(PUSH_EVENT_DEFAULTS.announcement),
  attendanceAtRisk: z.boolean().default(PUSH_EVENT_DEFAULTS.attendanceAtRisk),
})

export const notificationPrefsSchema = z.object({
  push: z.boolean().default(true),
  pushEvents: pushPrefsSchema.default(PUSH_EVENT_DEFAULTS),
  dailySummary: z.boolean().default(false),
  email: emailPrefsSchema.default({
    assignmentPosted: true,
    gradeReleased: true,
    complaintUpdated: true,
    announcement: true,
    attendanceAtRisk: true,
  }),
})

export type NotificationPrefs = z.infer<typeof notificationPrefsSchema>

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = notificationPrefsSchema.parse({})

/** Parse stored prefs JSON; anything malformed → defaults. Unknown
 * keys (calendarFeedNonce) are ignored here and preserved by the
 * merge-on-write in the settings action. */
export function parseNotificationPrefs(raw: unknown): NotificationPrefs {
  const parsed = notificationPrefsSchema.safeParse(raw ?? {})
  return parsed.success ? parsed.data : DEFAULT_NOTIFICATION_PREFS
}
