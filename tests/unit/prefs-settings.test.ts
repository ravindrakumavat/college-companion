import { describe, expect, it } from 'vitest'

import { DEFAULT_NOTIFICATION_PREFS, parseNotificationPrefs } from '@/lib/notification-prefs'
import { complaintSlaDueAt, lateGraceMs, parseCollegeSettings } from '@/lib/college-settings'

describe('parseNotificationPrefs', () => {
  it('defaults: email ON for all events, push only complaint + announcement', () => {
    const prefs = parseNotificationPrefs(null)
    expect(Object.values(prefs.email).every(Boolean)).toBe(true)
    expect(prefs.pushEvents).toEqual({
      assignmentPosted: false,
      gradeReleased: false,
      complaintUpdated: true,
      announcement: true,
      attendanceAtRisk: false,
    })
    expect(prefs.dailySummary).toBe(false)
  })

  it('honours stored toggles and fills the rest with defaults', () => {
    const prefs = parseNotificationPrefs({ email: { announcement: false } })
    expect(prefs.email.announcement).toBe(false)
    expect(prefs.email.gradeReleased).toBe(true)
  })

  it('malformed JSON falls back to defaults, never throws', () => {
    expect(parseNotificationPrefs('junk')).toEqual(DEFAULT_NOTIFICATION_PREFS)
    expect(parseNotificationPrefs({ email: { announcement: 'yes' } })).toEqual(
      DEFAULT_NOTIFICATION_PREFS,
    )
  })

  it('unknown keys (calendarFeedNonce) are ignored', () => {
    const prefs = parseNotificationPrefs({ calendarFeedNonce: 'abc' })
    expect(prefs).toEqual(DEFAULT_NOTIFICATION_PREFS)
  })
})

describe('parseCollegeSettings', () => {
  it('defaults: no late grace, 48h edit window, 168h lock, all categories', () => {
    const settings = parseCollegeSettings({})
    expect(settings.lateGraceHours).toBe(0)
    expect(settings.attendanceEditWindowHours).toBe(48)
    expect(settings.attendanceLockHours).toBe(168)
    expect(settings.complaintCategoriesEnabled).toHaveLength(5)
  })

  it('malformed settings fall back to defaults', () => {
    expect(parseCollegeSettings({ lateGraceHours: 9999 }).lateGraceHours).toBe(0)
    expect(parseCollegeSettings(null).lateGraceHours).toBe(0)
  })

  it('partial SLA override keeps other categories', () => {
    const settings = parseCollegeSettings({ complaintSlaHours: { HOSTEL: 24 } })
    expect(settings.complaintSlaHours.HOSTEL).toBe(24)
    expect(settings.complaintSlaHours.ACADEMIC).toBe(48)
  })

  it('lateGraceMs converts hours; complaintSlaDueAt adds category hours', () => {
    const settings = parseCollegeSettings({ lateGraceHours: 2 })
    expect(lateGraceMs(settings)).toBe(2 * 3600000)
    const raised = new Date('2026-12-01T00:00:00Z')
    expect(complaintSlaDueAt(raised, 'ACADEMIC', settings).toISOString()).toBe(
      '2026-12-03T00:00:00.000Z',
    )
  })
})
