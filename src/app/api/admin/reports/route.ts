import { NextResponse } from 'next/server'

import { z } from 'zod'

import { loadSession } from '@/lib/auth-server'
import {
  auditReportExport,
  buildReportCsv,
  getReportsScope,
  parseReportParams,
  reportFileName,
  type ReportName,
} from '@/lib/admin-reports'

// GET /api/admin/reports?report=attendance|complaints|assignments —
// one CSV export per report, with the same columns as the on-screen
// table and the same filters the page uses, so an export always
// contains the rows on screen. The caller is re-verified against the
// database here — the proxy never covers API routes, so this handler
// is the defence. Export is audit-logged (REPORT_EXPORTED, with the
// report name and filters); viewing a report writes nothing.
const querySchema = z.object({
  report: z.enum(['attendance', 'complaints', 'assignments']),
  termId: z.string().optional(),
  subjectId: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  category: z.string().optional(),
})

export async function GET(request: Request): Promise<NextResponse> {
  const ctx = await loadSession()
  if (!ctx) {
    return NextResponse.json({ error: 'Sign in to export reports.' }, { status: 401 })
  }
  if (!ctx.collegeId) {
    return NextResponse.json(
      { error: 'This account is not attached to a college.' },
      { status: 403 },
    )
  }
  if (!ctx.roles.includes('COLLEGE_ADMIN') && !ctx.roles.includes('HOD')) {
    return NextResponse.json(
      { error: 'Only college admins and heads of department can export reports.' },
      { status: 403 },
    )
  }
  const parsed = querySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  )
  if (!parsed.success) {
    return NextResponse.json({ error: 'Unknown report.' }, { status: 400 })
  }
  const scope = await getReportsScope(ctx)
  if (!scope) {
    // By this point the caller is an admin or an HoD with a college.
    // An HoD-only caller can only land here with no department
    // attached (getReportsScope fails closed); an admin lands here
    // only when the college row itself is missing.
    const hodOnly = ctx.roles.includes('HOD') && !ctx.roles.includes('COLLEGE_ADMIN')
    return NextResponse.json(
      {
        error: hodOnly
          ? 'No department is attached to this account.'
          : 'No college on this account.',
      },
      { status: 403 },
    )
  }
  const report: ReportName = parsed.data.report
  const filters = parseReportParams(parsed.data)
  const csv = await buildReportCsv(scope, report, filters)
  await auditReportExport(ctx, report, {
    termId: filters.termId ?? null,
    subjectId: filters.subjectId ?? null,
    from: filters.from ?? null,
    to: filters.to ?? null,
    category: filters.category ?? null,
  })
  // A UTF-8 BOM keeps Excel from mangling non-ASCII names.
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${reportFileName(report)}"`,
    },
  })
}
