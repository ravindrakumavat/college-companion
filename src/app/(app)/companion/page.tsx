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
//
// Height: the page is a flex column sized to the viewport minus
// the shell's main padding (mobile pb-28 clears the bottom tab
// bar), and the card takes the remaining space with min-h-0 — so
// the input and its disclaimer footer are always on screen and
// only the message list scrolls.
export default async function CompanionPage() {
  const ctx = await requireAuth()
  const status = await getCompanionStatus(ctx)
  return (
    <div className="flex h-[calc(100dvh-8.25rem)] flex-col gap-6 lg:h-[calc(100dvh-4rem)]">
      <PageHeader
        eyebrow="Companion"
        title="Ask about your records"
        description="Attendance, deadlines, timetable, grades and complaints — answered from your own data only, and labelled AI-generated."
      />
      <GlassCard className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col overflow-hidden">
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
