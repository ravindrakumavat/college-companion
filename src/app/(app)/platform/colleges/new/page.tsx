import { requireAuth } from '@/lib/auth-server'
import { PlatformOnlyNotice } from '@/components/shared/platform-only-notice'
import { CreateCollegeForm } from './create-college-form'

// Create a college tenant (S1): College row (TRIAL) + Subscription
// row (TRIALING, limits from the form) + first college admin invite,
// one action. The new college has no terms, subjects or users until
// its admin sets them up (A1/A2).
export default async function NewCollegePage() {
  const ctx = await requireAuth('/platform/colleges/new')
  if (!ctx.roles.includes('SUPER_ADMIN') || ctx.collegeId !== null || ctx.impersonation) {
    return <PlatformOnlyNotice />
  }
  return <CreateCollegeForm />
}
