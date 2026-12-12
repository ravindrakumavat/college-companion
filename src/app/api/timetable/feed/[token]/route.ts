import { NextResponse } from 'next/server'

import type { AuthContext } from '@/lib/auth-server'
import { verifyCalendarFeedToken } from '@/lib/calendar-feed'
import { prisma } from '@/lib/prisma'
import { getStudentScope, getTimetableData } from '@/lib/student-data'
import { buildTimetableIcs } from '@/lib/timetable-ics'
import { collegeHasFeature } from '@/lib/subscription'

// GET /api/timetable/feed/[token] — tokenised calendar subscribe feed
// (Phase 3, C4). Calendar apps (Google, Outlook) poll this URL with no
// session cookie; the HMAC token in the path is the credential (see
// src/lib/calendar-feed.ts). Returns the identical .ics as the
// signed-in export for that student. Any invalid token — malformed,
// unknown user, wrong signature, rotated nonce, deactivated or
// suspended account — is a uniform 404.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
): Promise<NextResponse> {
  const { token } = await params
  const userId = await verifyCalendarFeedToken(token)
  if (!userId) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  }
  // Roles and college come fresh from the database, exactly like a
  // session request — the token only identifies whose timetable.
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      collegeId: true,
      emailVerified: true,
      twoFactorEnabled: true,
      mustSetPassword: true,
      roles: { select: { role: true } },
    },
  })
  if (!user || !user.collegeId) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  }
  // Plan gate (E1): calendar feed is a Pro feature. Uniform 404 —
  // the token route never explains itself to unauthenticated polls.
  if (!(await collegeHasFeature(user.collegeId, 'calendar-feed'))) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  }
  const ctx: AuthContext = {
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      collegeId: user.collegeId,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      mustSetPassword: user.mustSetPassword,
    },
    collegeId: user.collegeId,
    roles: user.roles.map((r) => r.role),
  }
  const scope = await getStudentScope(ctx)
  if (!scope) {
    return NextResponse.json({ error: 'Not found.' }, { status: 404 })
  }
  const data = await getTimetableData(ctx, scope)
  return new NextResponse(buildTimetableIcs(data), {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="timetable.ics"',
      // The token is a credential — never let a shared cache store it.
      'Cache-Control': 'private, no-store',
    },
  })
}
