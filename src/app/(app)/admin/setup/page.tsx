import { requireAuth } from '@/lib/auth-server'
import { getAdminScope } from '@/lib/admin-data'
import { getSetupChecklist } from '@/lib/onboarding-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { SetupView } from './setup-view'

// Guided setup checklist (Phase 5, E2). Progress is derived from
// real data on every load — no stored flags. College-admin only;
// HoD sees the admin-only notice like the dashboard.
export default async function AdminSetupPage() {
  const ctx = await requireAuth('/admin/setup')
  const scope = await getAdminScope(ctx)
  if (!scope || !scope.canWrite) {
    return (
      <AdminOnlyNotice
        description="The setup checklist walks a new college admin from branding to first attendance."
        body="College admin tools are for college admins — ask your college admin if you should have access."
      />
    )
  }
  const steps = await getSetupChecklist(scope.collegeId)
  return <SetupView collegeName={scope.collegeName} steps={steps} />
}
