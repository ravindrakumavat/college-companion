import { impersonationMarker, requireAuth } from '@/lib/auth-server'
import { evaluateComplaintEscalations, getFacultyComplaints } from '@/lib/complaints'
import { getFacultyComplaintScope } from '@/lib/faculty-data'
import { parseEnumParam, parsePageParam } from '@/lib/student-data'
import { bestEffort } from '@/lib/action-result'
import { FacultyOnlyNotice } from '@/components/shared/faculty-only-notice'
import { StaffComplaintsView } from '@/components/shared/staff-complaints-view'

// Faculty complaint queue (Phase 2, A4). Complaints assigned to the
// signed-in faculty member — or, for HoD, their department's — with
// the same detail view as the admin queue (status change, internal
// notes, student-visible replies). Faculty never see the full queue.
// Assignment is HoD-only; a plain faculty member sees the assignee
// as read-only text.
//
// Complaints carry no term, so the queue resolves its scope from the
// caller (college + HoD department) without an active term — a term
// gap must not cut faculty/HoD off from complaints (A4 fix round).
export default async function FacultyComplaintsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    status?: string | string[]
    category?: string | string[]
    priority?: string | string[]
    overdue?: string | string[]
    page?: string | string[]
  }>
}) {
  const ctx = await requireAuth('/faculty/complaints')
  if (!ctx.roles.includes('FACULTY') && !ctx.roles.includes('HOD')) {
    return <FacultyOnlyNotice reason="not-faculty" />
  }
  const scope = await getFacultyComplaintScope(ctx)
  if (!scope) {
    return (
      <FacultyOnlyNotice reason="no-college" description="Complaints are scoped to your college." />
    )
  }
  const params = await searchParams
  const filters = {
    q: typeof params.q === 'string' ? params.q : undefined,
    status: parseEnumParam(
      params.status,
      ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const,
      undefined,
    ),
    category: parseEnumParam(
      params.category,
      ['HOSTEL', 'ACADEMIC', 'INFRASTRUCTURE', 'MESS', 'OTHER'] as const,
      undefined,
    ),
    priority: parseEnumParam(params.priority, ['LOW', 'MEDIUM', 'HIGH'] as const, undefined),
    overdue: params.overdue === 'true',
    page: parsePageParam(params.page),
  }
  // Escalation has no cron in Phase 2: it is evaluated when the queue
  // is loaded. Best-effort — a failed evaluation never breaks the page.
  await bestEffort('Complaint escalation evaluation', () =>
    evaluateComplaintEscalations(scope.collegeId, impersonationMarker(ctx)),
  )
  const data = await getFacultyComplaints(ctx, scope, filters)
  return (
    <StaffComplaintsView
      data={data}
      scope="faculty"
      canAssign={scope.isHod}
      filters={{
        q: filters.q ?? '',
        status: filters.status ?? 'all',
        category: filters.category ?? 'all',
        priority: filters.priority ?? 'all',
        overdue: filters.overdue,
        assigneeId: 'all',
      }}
    />
  )
}
