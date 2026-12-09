import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import { getStudentScope, getTimetableData } from '@/lib/student-data'

// GET /api/timetable/ics — the student's timetable as a calendar file,
// generated from real slots. Weekly slots become recurring events until
// the term ends (holidays excluded via EXDATE); exam slots become
// one-off events on their next occurrence.

const DAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU']

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n')
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** "2026-05-18" + "09:00" → "20260518T090000" (local floating time). */
function icsDateTime(date: Date, time: string): string {
  const [h, m] = time.split(':').map(Number)
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}T${pad(h)}${pad(m)}00`
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d)
  out.setDate(d.getDate() + n)
  return out
}

const textEncoder = new TextEncoder()

/**
 * RFC 5545 §3.1: a content line MUST NOT exceed 75 octets. Fold longer
 * lines by inserting CRLF followed by a single space; the continuation
 * line counts the space toward its own 75 octets. Byte-counted, so a
 * multi-byte character is never split.
 */
function foldLine(line: string): string {
  const chunks: string[] = []
  let current = ''
  let currentBytes = 0
  let limit = 75
  for (const ch of line) {
    const size = textEncoder.encode(ch).length
    if (currentBytes + size > limit) {
      chunks.push(current)
      current = ''
      currentBytes = 0
      limit = 74 // continuation lines start with a space
    }
    current += ch
    currentBytes += size
  }
  if (current !== '' || chunks.length === 0) chunks.push(current)
  return chunks.join('\r\n ')
}

export async function GET(): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx || !ctx.collegeId) {
    return NextResponse.json({ error: 'Sign in to export your timetable.' }, { status: 401 })
  }
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return NextResponse.json({ error: 'Your enrolment could not be found.' }, { status: 403 })
  }

  const data = await getTimetableData(ctx, scope)
  const termStart = new Date(data.term.startDate)
  const termEnd = new Date(data.term.endDate)
  const now = new Date()
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')
  // UNTIL is floating local time, like DTSTART — no trailing Z.
  // RFC 5545 requires UNTIL and DTSTART to share the same value type.
  const until = `${termEnd.getFullYear()}${pad(termEnd.getMonth() + 1)}${pad(termEnd.getDate())}T235959`

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//College Companion//Timetable//EN',
  ]

  for (const slot of data.slots) {
    if (slot.isExam) continue
    const summary = slot.subject ?? slot.title ?? 'Class'
    const description = [
      slot.faculty ? `Faculty: ${slot.faculty}` : '',
      slot.room ? `Room: ${slot.room}` : '',
    ]
      .filter(Boolean)
      .join(' · ')
    // First occurrence of this weekday on or after the term start.
    // dayOfWeek 0 = Monday; JS getDay() 0 = Sunday.
    const targetJsDay = (slot.dayOfWeek + 1) % 7
    let first = new Date(termStart)
    first.setHours(0, 0, 0, 0)
    while (first.getDay() !== targetJsDay) first = addDays(first, 1)

    const event: string[] = [
      'BEGIN:VEVENT',
      `UID:${slot.id}@collegecompanion`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDateTime(first, slot.startTime)}`,
      `DTEND:${icsDateTime(first, slot.endTime)}`,
      `RRULE:FREQ=WEEKLY;UNTIL=${until};BYDAY=${DAY_CODES[slot.dayOfWeek]}`,
    ]
    // Holiday overrides: a class does not happen on a holiday.
    const exdates = data.holidays
      .map((h) => new Date(`${h.date}T00:00:00`))
      .filter((d) => d >= termStart && d <= termEnd && d.getDay() === targetJsDay)
      .map((d) => icsDateTime(d, slot.startTime))
    if (exdates.length > 0) event.push(`EXDATE:${exdates.join(',')}`)
    event.push(`SUMMARY:${escapeIcs(summary)}`)
    if (description) event.push(`DESCRIPTION:${escapeIcs(description)}`)
    if (slot.room) event.push(`LOCATION:${escapeIcs(slot.room)}`)
    event.push('END:VEVENT')
    lines.push(...event)
  }

  for (const exam of data.exams) {
    const targetJsDay = (exam.dayOfWeek + 1) % 7
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    const add = (targetJsDay - d.getDay() + 7) % 7
    let at = addDays(d, add)
    // An exam earlier today is already over — emit next week's
    // occurrence, mirroring the dashboard's next-exam logic.
    const [eh, em] = exam.startTime.split(':').map(Number)
    const atDateTime = new Date(at)
    atDateTime.setHours(eh, em, 0, 0)
    if (atDateTime < now) at = addDays(at, 7)
    const summary = `Exam: ${exam.subject ?? exam.title ?? 'Exam'}`
    lines.push(
      'BEGIN:VEVENT',
      `UID:${exam.id}-exam@collegecompanion`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDateTime(at, exam.startTime)}`,
      `DTEND:${icsDateTime(at, exam.endTime)}`,
      `SUMMARY:${escapeIcs(summary)}`,
      ...(exam.room ? [`LOCATION:${escapeIcs(exam.room)}`] : []),
      'END:VEVENT',
    )
  }

  lines.push('END:VCALENDAR')
  return new NextResponse(lines.map(foldLine).join('\r\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="timetable.ics"',
    },
  })
}
