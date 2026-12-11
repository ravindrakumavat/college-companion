import { requireAuth } from '@/lib/auth-server'
import { getAdminUsersData, getHoDUsersData, getPromotionFormData } from '@/lib/admin-data'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { GlassCard } from '@/components/shared/glass-card'
import { PageHeader } from '@/components/shared/page-header'
import { AdminUsersView } from './admin-users-view'
import { PromoteForm } from './promote-form'

// Admin user management (Phase 2, A2). College admins manage every
// user of their college; HoD sees the users of their department
// read-only. Anyone else gets the polite notice, never a throw from
// the page (a throw lands in the error boundary as a crash screen).
export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const ctx = await requireAuth('/admin/users')
  const params = await searchParams

  if (ctx.roles.includes('COLLEGE_ADMIN') && ctx.collegeId) {
    const [data, promotion] = await Promise.all([
      getAdminUsersData(ctx.collegeId, params),
      getPromotionFormData(ctx.collegeId),
    ])
    return (
      <div className="space-y-6">
        <PageHeader
          title="Users"
          description="Everyone at your college — invite, deactivate, reset access, manage roles, and promote a section to the next term."
          eyebrow="Admin"
        />
        <AdminUsersView data={data} currentUserId={ctx.user.id} />
        <PromoteForm
          terms={promotion.terms}
          sections={promotion.sections}
          batches={promotion.batches}
        />
      </div>
    )
  }

  if (ctx.roles.includes('HOD')) {
    const data = await getHoDUsersData(ctx, params)
    if (!data) {
      return (
        <div className="space-y-6">
          <PageHeader
            title="Users"
            description="Everyone in your department."
            eyebrow="Head of Department"
          />
          <GlassCard className="p-6">
            <p className="text-sm leading-relaxed">
              Your account has no department assigned, so there is no user list to show. Ask your
              college admin to assign your department.
            </p>
          </GlassCard>
        </div>
      )
    }
    return (
      <div className="space-y-6">
        <PageHeader
          title="Users"
          description="Everyone in your department — read-only. User changes are an admin tool."
          eyebrow="Head of Department"
        />
        <AdminUsersView data={data} currentUserId={ctx.user.id} />
      </div>
    )
  }

  return (
    <AdminOnlyNotice
      description="User management is an admin tool — it changes other people's accounts."
      body="You are signed in without an admin account. Ask your college admin, or sign in with an admin account."
    />
  )
}
