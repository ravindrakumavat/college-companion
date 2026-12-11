import { requireAuth } from '@/lib/auth-server'
import { listTenants } from '@/lib/platform-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { TenantListView } from './tenant-list-view'

// Platform tenant list (S1). Every college with its status, plan,
// counts, storage and last import. The super-admin never uses the
// student/faculty/admin pages — this is their home.
export default async function PlatformPage() {
  const ctx = await requireAuth('/platform')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const tenants = await listTenants()
  return <TenantListView tenants={tenants} />
}
