import { describe, expect, it } from 'vitest'

import { timeToMinutes, timesOverlap } from '@/lib/timetable'
import { buildTimetableIcs } from '@/lib/timetable-ics'
import type { TimetableData } from '@/lib/student-data'

describe('timesOverlap (conflict detection)', () => {
  it('back-to-back slots do not conflict', () => {
    expect(timesOverlap('09:00', '10:00', '10:00', '11:00')).toBe(false)
  })

  it('strictly overlapping slots conflict, either order', () => {
    expect(timesOverlap('09:00', '10:00', '09:30', '10:30')).toBe(true)
    expect(timesOverlap('09:30', '10:30', '09:00', '10:00')).toBe(true)
    expect(timesOverlap('09:00', '11:00', '09:30', '10:00')).toBe(true)
  })

  it('disjoint slots do not conflict', () => {
    expect(timesOverlap('09:00', '10:00', '11:00', '12:00')).toBe(false)
  })

  it('timeToMinutes parses wall-clock strings', () => {
    expect(timeToMinutes('09:30')).toBe(570)
    expect(timeToMinutes('00:00')).toBe(0)
  })
})

const data = (overrides: Partial<TimetableData> = {}): TimetableData =>
  ({
    term: { name: 'Semester 6', startDate: '2026-01-05', endDate: '2026-05-15' },
    holidays: [{ date: '2026-01-12', name: 'Holiday' }],
    slots: [
      {
        id: 'slot-1',
        dayOfWeek: 0, // Monday
        startTime: '09:00',
        endTime: '10:00',
        subject: 'Systems, Design; Lab',
        title: null,
        faculty: 'Dr. Rao',
        room: 'A-101',
        isExam: false,
        type: 'LECTURE',
      },
    ],
    exams: [],
    ...overrides,
  }) as TimetableData

describe('buildTimetableIcs', () => {
  it('emits a weekly recurring event with escaped summary', () => {
    const ics = buildTimetableIcs(data())
    expect(ics).toContain('BEGIN:VCALENDAR')
    expect(ics).toContain('RRULE:FREQ=WEEKLY')
    expect(ics).toContain('BYDAY=MO')
    expect(ics).toContain('SUMMARY:Systems\\, Design\\; Lab')
    expect(ics).toContain('LOCATION:A-101')
  })

  it('excludes holidays on the slot weekday via EXDATE', () => {
    // 2026-01-12 is a Monday.
    expect(buildTimetableIcs(data())).toContain('EXDATE:20260112T090000')
  })

  it('folds lines at 75 octets', () => {
    const ics = buildTimetableIcs(
      data({
        slots: [
          {
            id: 'slot-long',
            dayOfWeek: 1,
            startTime: '09:00',
            endTime: '10:00',
            subject:
              'A very long subject name that definitely exceeds seventy-five octets in total',
            title: null,
            faculty: null,
            room: null,
            isExam: false,
            type: 'LECTURE',
          },
        ],
      } as Partial<TimetableData>),
    )
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
  })
})
