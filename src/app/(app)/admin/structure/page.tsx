import { requireAuth } from '@/lib/auth-server'
import { getAdminScope, getStructureData } from '@/lib/admin-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { StructureView } from './structure-view'

// Structure management (Phase 2, A1). One page with sections, not
// seven pages — the entities are small and the admin works across
// them in one sitting. College admins get full CRUD; HoD sees their
// department's structure read-only (no edit controls).
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a non-admin opening this page used to see a
// "Something went wrong" crash screen instead of a plain denial.
export default async function StructurePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>
}) {
  const ctx = await requireAuth('/admin/structure')
  const scope = await getAdminScope(ctx)
  if (!scope) {
    return (
      <AdminOnlyNotice
        description="Structure is managed by your college admin."
        body="Structure is managed by your college admin — ask them if you should have access."
      />
    )
  }
  const params = await searchParams
  const q = typeof params.q === 'string' ? params.q : undefined
  const data = await getStructureData(scope, q)
  return (
    <StructureView
      data={data}
      canWrite={scope.canWrite}
      departmentName={scope.department?.name ?? null}
      isHod={scope.isHod}
      filters={{ q: q ?? '' }}
    />
  )
}
