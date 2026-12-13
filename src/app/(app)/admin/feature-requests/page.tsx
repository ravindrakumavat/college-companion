import { requireCollegeAdmin } from '@/lib/auth-server'
import { listCollegeFeatureRequests } from '@/lib/feature-request-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { AdminFeatureRequestsView } from './feature-requests-view'

// Feature requests (Phase 6, F2): this college's admins tell the
// platform what they need. Tenant-scoped list; statuses are set by
// the platform and shown here so the college can see progress.
export default async function AdminFeatureRequestsPage() {
  const ctx = await requireCollegeAdmin()
  if (!ctx) {
    return <AdminOnlyNotice />
  }
  const requests = await listCollegeFeatureRequests(ctx.collegeId)
  return <AdminFeatureRequestsView requests={requests} />
}
