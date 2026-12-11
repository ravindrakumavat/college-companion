import { notFound } from 'next/navigation'

import { requireAuth } from '@/lib/auth-server'
import { getTenant, listTenantImpersonations, listTenantUsers } from '@/lib/platform-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { TenantDetailView } from './tenant-detail-view'

// Tenant detail (S1): plan + limits editor, subscription + invoices
// (read-only), health, suspend / reactivate, and the impersonation
// launcher with the session list.
export default async function TenantDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireAuth()
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const { id } = await params
  const [tenant, users, sessions] = await Promise.all([
    getTenant(id),
    listTenantUsers(id),
    listTenantImpersonations(id, 10),
  ])
  if (!tenant) {
    notFound()
  }
  return <TenantDetailView tenant={tenant} users={users} sessions={sessions} />
}
