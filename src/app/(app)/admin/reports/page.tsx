import { requireAuth } from '@/lib/auth-server'
import {
  getAssignmentReport,
  getAttendanceReport,
  getComplaintReport,
  getReportSubjects,
  getReportsScope,
  parseReportParams,
  resolveReportTerm,
} from '@/lib/admin-reports'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { AdminReportsView } from './admin-reports-view'
import { featureGateError } from '@/lib/subscription'

// Reports page (Phase 2, A6 — one page, three sections). College
// admins see their college; HoD sees their department, scoped
// automatically with a note saying so. Faculty and students get the
// polite notice — their own numbers live in F4, not here. Viewing a
// report writes nothing to the audit log; only CSV exports do.
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{
    termId?: string | string[]
    subjectId?: string | string[]
    from?: string | string[]
    to?: string | string[]
    category?: string | string[]
  }>
}) {
  const ctx = await requireAuth('/admin/reports')
  const isAdmin = ctx.roles.includes('COLLEGE_ADMIN')
  const isHod = ctx.roles.includes('HOD')
  if (!isAdmin && !isHod) {
    return (
      <AdminOnlyNotice
        title="Reports are for college admins and heads of department"
        description="Attendance, complaint and assignment reports cover the whole college — they are an admin tool."
        body="You are signed in with an account that cannot see college-wide reports. Your own numbers are on your dashboard and class pages — ask your college admin for a college-wide report."
      />
    )
  }
  // Plan gate (E1): reports are a Plus feature.
  const gateError = await featureGateError(ctx.collegeId, 'reports')
  if (gateError) {
    return (
      <AdminOnlyNotice
        title="Reports are part of the Plus plan"
        description={gateError}
        body="Your data is untouched — upgrade the college plan to unlock attendance, complaint and assignment reports."
      />
    )
  }
  const scope = await getReportsScope(ctx)
  if (!scope) {
    // An HoD-only caller lands here with no department attached
    // (getReportsScope fails closed rather than showing college-wide
    // data); an admin lands here only when the college row is missing.
    if (isHod && !isAdmin) {
      return (
        <AdminOnlyNotice
          title="No department attached to this account"
          description="Reports for heads of department are scoped to a department, and this account has none attached."
          body="Ask your college admin to attach a department to this account."
        />
      )
    }
    return (
      <AdminOnlyNotice
        title="No college on this account"
        description="Reports are scoped to a college, and this account belongs to none."
        body="Ask your platform admin to attach this account to a college."
      />
    )
  }
  const params = await searchParams
  const filters = parseReportParams({
    termId: typeof params.termId === 'string' ? params.termId : undefined,
    subjectId: typeof params.subjectId === 'string' ? params.subjectId : undefined,
    from: typeof params.from === 'string' ? params.from : undefined,
    to: typeof params.to === 'string' ? params.to : undefined,
    category: typeof params.category === 'string' ? params.category : undefined,
  })
  const term = resolveReportTerm(scope, filters.termId)
  const [attendance, complaints, assignments, subjects] = await Promise.all([
    getAttendanceReport(scope, filters),
    getComplaintReport(scope, filters),
    getAssignmentReport(scope, filters),
    term ? getReportSubjects(scope, term.id) : Promise.resolve([]),
  ])
  return (
    <AdminReportsView
      scope={{
        isHod: scope.isHod,
        departmentName: scope.department?.name ?? null,
        collegeName: scope.collegeName,
        attendanceThreshold: scope.attendanceThreshold,
      }}
      terms={scope.terms}
      subjects={subjects}
      selectedTermId={term?.id ?? null}
      activeTermId={scope.term?.id ?? null}
      attendance={attendance}
      complaints={complaints}
      assignments={assignments}
      filters={{
        termId: term?.id ?? '',
        subjectId: filters.subjectId ?? '',
        from: complaints.from,
        to: complaints.to,
        category: filters.category ?? 'all',
      }}
    />
  )
}
