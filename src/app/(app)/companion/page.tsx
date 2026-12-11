import { requireAuth } from '@/lib/auth-server'
import { getCompanionStatus } from '@/lib/ai/companion'
import { initialsOf } from '@/lib/utils'
import { GlassCard } from '@/components/shared/glass-card'
import { PageHeader } from '@/components/shared/page-header'
import { CompanionChat } from '@/components/shared/ask-companion'

// AI companion page (Phase 3, C1). Same chat as the topbar sheet,
// full-page. The companion answers only from the signed-in user's
// own records; the platform super-admin (no college) gets the
// honest unavailable state from getCompanionStatus, like everyone
// else when the kill switch is off or no key is configured.
export default async function CompanionPage() {
  const ctx = await requireAuth()
  const status = await getCompanionStatus(ctx)
  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Companion"
        title="Ask about your records"
        description="Attendance, deadlines, timetable, grades and complaints — answered from your own data only, and labelled AI-generated."
      />
      <GlassCard className="mx-auto flex h-[70vh] max-w-3xl flex-col overflow-hidden">
        <CompanionChat
          status={{
            available: status.available,
            message: status.message,
            remainingToday: status.remainingToday,
            dailyLimit: status.dailyLimit,
          }}
          firstName={ctx.user.name.split(' ')[0] ?? ctx.user.name}
          initials={initialsOf(ctx.user.name)}
        />
      </GlassCard>
    </div>
  )
}
