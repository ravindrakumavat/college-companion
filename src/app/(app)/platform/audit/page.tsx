import { requireAuth } from '@/lib/auth-server'
import { listAuditActions, listPlatformAudit, listTenants } from '@/lib/platform-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { AuditListView } from './audit-list-view'

// Platform audit log (S1): every action across all colleges, with
// college + action filters and server pagination. In-session actions
// carry the impersonation marker in their newValue.
export default async function PlatformAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ collegeId?: string; action?: string; page?: string }>
}) {
  const ctx = await requireAuth('/platform/audit')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const params = await searchParams
  const page = Math.max(1, Number.parseInt(params.page ?? '1', 10) || 1)
  const [result, tenants, actions] = await Promise.all([
    listPlatformAudit({ collegeId: params.collegeId, action: params.action, page }),
    listTenants(),
    listAuditActions(),
  ])
  return (
    <AuditListView
      data={result}
      tenants={tenants}
      actions={actions}
      filters={{ collegeId: params.collegeId ?? '', action: params.action ?? '' }}
    />
  )
}
