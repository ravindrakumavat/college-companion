import { GlassCard } from './glass-card'
import { PageHeader } from './page-header'

// Shown on /platform pages when the signed-in user is not a platform
// super-admin. Never an empty page, never a crash — the role check
// does not throw from a page (a throw lands in the error boundary).
// An impersonated session sees this too: the platform console requires
// a real super-admin session, never the target user's identity.
export function PlatformOnlyNotice() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Platform"
        title="This console is for platform admins"
        description="Tenant management, plans and support sessions live here — not in a college account."
      />
      <GlassCard className="p-6">
        <p className="text-sm leading-relaxed">
          You are signed in with a college account. The platform console is only for the College
          Companion team — ask them if you should have access.
        </p>
      </GlassCard>
    </div>
  )
}
