import { NextResponse, type NextRequest } from 'next/server'

import { getStudentForViewer, loadSession, requiresTwoFactor } from '@/lib/auth-server'

// T1 verification hook for cross-student isolation (Phase 1 exit
// criterion: opening another student's record returns a permission
// error — tested, not assumed). Loads a student record ONLY through
// the DAL (getStudentForViewer / canAccessStudent); anything else is
// a 403. T2 replaces the page data sources properly; this endpoint
// exists so isolation is testable now.
//
// Not covered by the proxy matcher (api is excluded), so this route
// verifies the session itself and answers in JSON, never redirects.

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx) {
    return NextResponse.json({ error: 'Unauthenticated.' }, { status: 401 })
  }
  if (requiresTwoFactor(ctx)) {
    return NextResponse.json(
      { error: 'Two-factor authentication is required for your role.' },
      { status: 403 },
    )
  }
  const { id } = await params
  const student = await getStudentForViewer(ctx, id)
  if (!student) {
    return NextResponse.json(
      { error: 'You do not have permission to view this student.' },
      { status: 403 },
    )
  }
  return NextResponse.json({ student })
}
