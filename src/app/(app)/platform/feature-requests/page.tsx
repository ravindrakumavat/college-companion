import { requireAuth } from '@/lib/auth-server'
import { listFeatureRequests } from '@/lib/feature-request-data'
import { listTenants } from '@/lib/platform-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { FeatureRequestsView } from './feature-requests-view'

// Feature-request log (Phase 6, F2). Grouped by normalised title
// with the count of distinct requesting colleges — build what
// multiple colleges need, configure what one college needs.
export default async function PlatformFeatureRequestsPage() {
  const ctx = await requireAuth('/platform/feature-requests')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const [requests, tenants] = await Promise.all([listFeatureRequests(), listTenants()])
  return (
    <FeatureRequestsView
      requests={requests}
      colleges={tenants.map((t) => ({ id: t.id, name: t.name }))}
    />
  )
}
