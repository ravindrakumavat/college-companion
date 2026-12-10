import { requireAuth } from '@/lib/auth-server'
import { AdminOnlyNotice } from '@/components/shared/admin-only-notice'
import { PageHeader } from '@/components/shared/page-header'
import InviteForm from './invite-form'

// Invite page (Phase 1, minimal admin surface). College admins invite
// students and staff by college email; the invitee activates the account
// from the emailed link. There is no open registration.
//
// The role check does NOT throw here: a throw from a page lands in
// the error boundary, and a student opening this page used to see a
// "Something went wrong" crash screen instead of a plain denial.
export default async function InvitePage() {
  const ctx = await requireAuth('/admin/invite')
  if (!ctx.roles.includes('COLLEGE_ADMIN')) {
    return <AdminOnlyNotice />
  }
  return (
    <div className="space-y-6">
      <PageHeader
        title="Invite a user"
        description="Create an account for a student or staff member. They will receive an activation email and set their own password."
        eyebrow="Admin"
      />
      <InviteForm />
    </div>
  )
}
