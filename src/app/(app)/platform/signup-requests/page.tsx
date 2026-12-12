import { requireAuth } from '@/lib/auth-server'
import { listSignupRequests } from '@/lib/onboarding-data'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { SignupRequestsView } from './signup-requests-view'

// College signup requests (Phase 5, E2). Manual approval always:
// approving creates the tenant + trial + first-admin invite through
// the existing platform path; rejecting records a reason.
export default async function PlatformSignupRequestsPage() {
  const ctx = await requireAuth('/platform/signup-requests')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  const requests = await listSignupRequests()
  return <SignupRequestsView requests={requests} />
}
