import { GlassCard } from './glass-card'
import { PageHeader } from './page-header'

// Shown on the admin import page when the signed-in user is not a
// college admin. Never an empty page, never a crash — the role check
// throws, and a throw from a page lands in the error boundary, which
// is why a student used to see "Something went wrong" here.
export function AdminOnlyNotice() {
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin"
        title="This page is for college admins"
        description="CSV import is an admin tool — it writes other people's records."
      />
      <GlassCard className="p-6">
        <p className="text-sm leading-relaxed">
          You are signed in with a student account. Ask your college admin to run the import, or
          sign in with an admin account.
        </p>
      </GlassCard>
    </div>
  )
}
