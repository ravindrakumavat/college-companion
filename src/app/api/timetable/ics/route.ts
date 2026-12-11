import { NextResponse } from 'next/server'

import { loadSession } from '@/lib/auth-server'
import { getStudentScope, getTimetableData } from '@/lib/student-data'
import { buildTimetableIcs } from '@/lib/timetable-ics'

// GET /api/timetable/ics — the student's timetable as a calendar file,
// generated from real slots. The subscribe feed
// (/api/timetable/feed/[token]) returns the identical calendar for
// calendar apps that poll a URL; both share buildTimetableIcs.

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
  return new NextResponse(buildTimetableIcs(data), {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="timetable.ics"',
    },
  })
}
