import { impersonationMarker, requireAuth, requireCollegeAdmin } from '@/lib/auth-server'
import { evaluateComplaintEscalations, getAdminComplaints } from '@/lib/complaints'
import { parseEnumParam, parsePageParam } from '@/lib/student-data'
import { bestEffort } from '@/lib/action-result'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { StaffComplaintsView } from '@/components/shared/staff-complaints-view'

// Admin complaint queue (Phase 2, A4). The whole college: filters,
// per-row assignment, priority change, status workflow, SLA due
// display, and a detail view with the full history timeline,
// internal notes and student-visible replies.
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a student opening this page used to see a
// "Something went wrong" crash screen instead of a plain denial.
export default async function AdminComplaintsPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string | string[]
    status?: string | string[]
    category?: string | string[]
    priority?: string | string[]
    overdue?: string | string[]
    assigneeId?: string | string[]
    page?: string | string[]
  }>
}) {
  const ctx = await requireAuth('/admin/complaints')
  if (!ctx.roles.includes('COLLEGE_ADMIN')) {
    return <AdminOnlyNotice />
  }
  const adminCtx = await requireCollegeAdmin()
  if (!adminCtx) {
    return <AdminOnlyNotice />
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
    assigneeId: typeof params.assigneeId === 'string' ? params.assigneeId : undefined,
    page: parsePageParam(params.page),
  }
  // Escalation has no cron in Phase 2: it is evaluated when the queue
  // is loaded. Best-effort — a failed evaluation never breaks the page.
  await bestEffort('Complaint escalation evaluation', () =>
    evaluateComplaintEscalations(adminCtx.collegeId, impersonationMarker(ctx)),
  )
  const data = await getAdminComplaints(
    adminCtx.collegeId,
    ctx.user.id,
    filters,
    impersonationMarker(ctx),
  )
  return (
    <StaffComplaintsView
      data={data}
      scope="admin"
      canAssign
      filters={{
        q: filters.q ?? '',
        status: filters.status ?? 'all',
        category: filters.category ?? 'all',
        priority: filters.priority ?? 'all',
        overdue: filters.overdue,
        assigneeId: filters.assigneeId ?? 'all',
      }}
    />
  )
}
