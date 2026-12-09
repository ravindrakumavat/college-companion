import { requireRole } from '@/lib/auth-server'
import { PageHeader } from '@/components/shared/page-header'
import InviteForm from './invite-form'

// Invite page (Phase 1, minimal admin surface). College admins invite
// students and staff by college email; the invitee activates the account
// from the emailed link. There is no open registration.
export default async function InvitePage() {
  await requireRole(['COLLEGE_ADMIN'], '/admin/invite')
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
