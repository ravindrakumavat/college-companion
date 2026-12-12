import { requireAuth } from '@/lib/auth-server'
import { getAdminDashboardData, getAdminScope } from '@/lib/admin-data'
import { getSetupChecklist } from '@/lib/onboarding-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { AdminDashboardView } from './admin-dashboard-view'

// Admin dashboard (Phase 2, A1). College counts, pending items
// (unassigned complaints, recent imports), storage usage vs quota,
// subscription state. Admin-only — HoD work lives under
// /admin/structure (read-only) and the faculty pages.
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a non-admin opening this page used to see a
// "Something went wrong" crash screen instead of a plain denial.
export default async function AdminDashboardPage() {
  const ctx = await requireAuth('/admin')
  const scope = await getAdminScope(ctx)
  if (!scope || !scope.canWrite) {
    return (
      <AdminOnlyNotice
        description="The admin dashboard shows your college's counts, pending work, storage and subscription."
        body="College admin tools are for college admins — ask your college admin if you should have access."
      />
    )
  }
  const [data, setupSteps] = await Promise.all([
    getAdminDashboardData(scope),
    getSetupChecklist(scope.collegeId),
  ])
  return <AdminDashboardView data={data} setupSteps={setupSteps} />
}
